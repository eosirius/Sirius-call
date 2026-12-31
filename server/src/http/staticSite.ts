import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

/**
 * Entrega o site (a pasta `client/dist`) já comprimido e com cache certo.
 *
 * - Cada arquivo é lido uma vez e fica na memória (o site inteiro tem poucos MB).
 * - JavaScript, CSS, HTML, SVG e wasm são comprimidos uma única vez (Brotli ou gzip, conforme o navegador aceita)
 *   e a versão pronta é reaproveitada: o custo de CPU por pedido é praticamente zero.
 * - `/assets/*` tem o hash no nome, então fica em cache por 1 ano; `index.html` e `sw.js` sempre são revalidados
 *   (o primeiro aponta para os arquivos novos depois de um deploy; o segundo é como o app instalado descobre a versão nova); o resto fica 1 hora.
 * - Arquivo de `/assets` que não existe devolve 404 de verdade (e não o index.html): depois de um deploy, uma aba antiga
 *   que pede um pedaço velho recebe erro claro em vez de uma página HTML no lugar do JavaScript.
 */

const brotli = promisify(brotliCompress);
const gz = promisify(gzip);

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg", ".wasm", ".txt", ".map", ".ico"]);

/** Abaixo disso comprimir não compensa. */
const MIN_COMPRESS_BYTES = 1024;
/** Arquivos maiores que isso não ficam na memória (não deveria haver nenhum no site). */
const MAX_CACHED_BYTES = 16 * 1024 * 1024;

type Encoding = "br" | "gzip" | "identity";

interface Entry {
  type: string;
  raw: Buffer;
  etag: string;
  immutable: boolean;
  /** Sempre revalidado: o index.html e o service worker (sw.js), que é quem o navegador consulta para saber se há versão nova. */
  revalidate: boolean;
  compressible: boolean;
  /** Versões comprimidas, calculadas uma vez. */
  encoded: Partial<Record<"br" | "gzip", Promise<Buffer>>>;
}

/** Escolhe a melhor compressão que o navegador aceita (respeita `q=0`). */
export function pickEncoding(acceptEncoding: string | undefined): Encoding {
  if (!acceptEncoding) return "identity";
  const accepted = new Map<string, number>();
  for (const part of acceptEncoding.split(",")) {
    const [name, ...params] = part.trim().toLowerCase().split(";");
    if (!name) continue;
    const q = params.map((p) => /^\s*q=([\d.]+)/.exec(p)?.[1]).find(Boolean);
    accepted.set(name, q === undefined ? 1 : Number(q));
  }
  const ok = (name: string) => (accepted.get(name) ?? accepted.get("*") ?? 0) > 0;
  if (ok("br")) return "br";
  if (ok("gzip")) return "gzip";
  return "identity";
}

function compress(entry: Entry, encoding: "br" | "gzip"): Promise<Buffer> {
  let job = entry.encoded[encoding];
  if (!job) {
    job =
      encoding === "br"
        ? brotli(entry.raw, {
            params: {
              [constants.BROTLI_PARAM_QUALITY]: 11,
              [constants.BROTLI_PARAM_SIZE_HINT]: entry.raw.length,
            },
          })
        : gz(entry.raw, { level: 9 });
    entry.encoded[encoding] = job;
  }
  return job;
}

async function listFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) out.push(...(await listFiles(full)));
    else if (item.isFile()) out.push(full);
  }
  return out;
}

export interface StaticSite {
  handler: (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => void;
  /** Prepara em segundo plano as versões comprimidas, para o primeiro visitante não esperar. */
  warmUp: () => Promise<void>;
}

export function createStaticSite(root: string): StaticSite {
  const resolvedRoot = path.resolve(root);
  const cache = new Map<string, Promise<Entry | null>>();

  async function load(file: string): Promise<Entry | null> {
    try {
      const info = await stat(file);
      if (!info.isFile() || info.size > MAX_CACHED_BYTES) return null;
      const raw = await readFile(file);
      const ext = path.extname(file).toLowerCase();
      const relative = path.relative(resolvedRoot, file).split(path.sep).join("/");
      return {
        type: TYPES[ext] ?? "application/octet-stream",
        raw,
        etag: createHash("sha1").update(raw).digest("base64url").slice(0, 27),
        immutable: relative.startsWith("assets/"),
        revalidate: relative === "sw.js" || ext === ".html",
        compressible: COMPRESSIBLE.has(ext) && raw.length >= MIN_COMPRESS_BYTES,
        encoded: {},
      };
    } catch {
      return null;
    }
  }

  function entryFor(file: string): Promise<Entry | null> {
    let entry = cache.get(file);
    if (!entry) {
      entry = load(file);
      cache.set(file, entry);
      // Arquivo inexistente não fica no cache: ele pode aparecer depois (ex.: durante um deploy local).
      void entry.then((found) => {
        if (!found) cache.delete(file);
      });
    }
    return entry;
  }

  async function serve(req: IncomingMessage, res: ServerResponse, entry: Entry): Promise<void> {
    const encoding = entry.compressible ? pickEncoding(req.headers["accept-encoding"]) : "identity";
    const body = encoding === "identity" ? entry.raw : await compress(entry, encoding);
    // Cada versão tem o seu ETag: o navegador nunca confunde uma com a outra.
    const etag = `"${entry.etag}${encoding === "identity" ? "" : `-${encoding}`}"`;

    res.setHeader("Content-Type", entry.type);
    res.setHeader("ETag", etag);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", entry.immutable ? "public, max-age=31536000, immutable" : entry.revalidate ? "no-cache" : "public, max-age=3600");
    if (entry.compressible) res.setHeader("Vary", "Accept-Encoding");
    if (encoding !== "identity") res.setHeader("Content-Encoding", encoding);

    const sent = req.headers["if-none-match"];
    if (sent && sent.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag)) {
      res.statusCode = 304;
      res.end();
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Length", String(body.length));
    res.end(req.method === "HEAD" ? undefined : body);
  }

  function handler(req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void): void {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    } catch {
      next();
      return;
    }
    if (pathname.includes("\0")) {
      next();
      return;
    }
    // Nunca sai da pasta do site (../ e afins).
    const target = path.resolve(resolvedRoot, `.${pathname}`);
    if (target !== resolvedRoot && !target.startsWith(resolvedRoot + path.sep)) {
      next();
      return;
    }

    void (async () => {
      const isDir = pathname.endsWith("/");
      const direct = isDir ? null : await entryFor(target);
      if (direct) return serve(req, res, direct);

      // Arquivos de verdade que sumiram (um .js, uma imagem) dão 404. Só "endereços de página" caem no index.html.
      if (path.extname(pathname) !== "" || pathname.startsWith("/assets/")) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        res.end("Não encontrado.");
        return;
      }
      const index = await entryFor(path.join(resolvedRoot, "index.html"));
      if (!index) return next();
      return serve(req, res, index);
    })().catch(next);
  }

  async function warmUp(): Promise<void> {
    try {
      for (const file of await listFiles(resolvedRoot)) {
        const entry = await entryFor(file);
        if (entry?.compressible) {
          // Um de cada vez, para não disputar CPU com quem já está usando o app.
          await compress(entry, "br");
          await compress(entry, "gzip");
        }
      }
    } catch {
      // É só adiantar trabalho: se falhar, a primeira visita comprime na hora.
    }
  }

  return { handler, warmUp };
}
