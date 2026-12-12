import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { isMediaKey } from "../chat/media.js";
import { getMediaStore } from "../chat/mediaStore.js";

export const chatMediaRouter = Router();

// Uma conversa com várias fotos abre todas de uma vez, e o vídeo pede trechos conforme a pessoa avança.
const readLimiter = createRateLimiter({ max: 900, windowMs: 60 * 1000 });

/** Lê o cabeçalho Range ("bytes=0-99", "bytes=100-", "bytes=-500"). null = sem Range; "invalid" = fora do arquivo. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | "invalid" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return null;
  let start: number;
  let end: number;
  if (match[1] === "") {
    const suffix = Number(match[2]);
    if (suffix <= 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return "invalid";
  return { start, end };
}

// GET /api/chat-media/:key  -> a foto ou o vídeo de uma mensagem (público: <img> e <video> não mandam o cabeçalho de login;
// o nome do arquivo é aleatório de 128 bits e não dá para adivinhar, igual às fotos de perfil). Aceita Range, para o vídeo
// poder avançar e voltar sem baixar tudo.
chatMediaRouter.get("/:key", async (req, res, next) => {
  try {
    if (!readLimiter.consume(req.ip ?? "desconhecido")) {
      res.status(429).end();
      return;
    }
    const key = req.params.key;
    const store = getMediaStore();
    const info = isMediaKey(key) ? await store.info(key) : null;
    if (!info) {
      res.status(404).json({ error: "Arquivo não encontrado (apagado ou expirado)." });
      return;
    }
    const headers: Record<string, string> = {
      "Content-Type": info.mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
      "Cross-Origin-Resource-Policy": "cross-origin",
    };
    const range = parseRange(req.headers.range, info.size);
    if (range === "invalid") {
      res.status(416).set({ "Content-Range": `bytes */${info.size}` }).end();
      return;
    }
    const start = range ? range.start : 0;
    const end = range ? range.end : info.size - 1;
    const data = await store.read(key, start, end);
    if (!data) {
      res.status(404).json({ error: "Arquivo não encontrado (apagado ou expirado)." });
      return;
    }
    headers["Content-Length"] = String(data.length);
    if (range) headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
    res.status(range ? 206 : 200).set(headers).end(data);
  } catch (err) {
    next(err);
  }
});
