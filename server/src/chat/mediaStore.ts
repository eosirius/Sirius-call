import { randomBytes } from "node:crypto";
import { mkdir, open, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SqlPool } from "../storage/sql.js";
import { detectMedia, isMediaKey, type MediaMime } from "./media.js";

// Armazenamento dos arquivos de foto e vídeo das mensagens. Duas versões com o mesmo contrato:
// arquivos em DATA_DIR/chat-media (modo local) e a tabela `chat_media` do Postgres (quando há DATABASE_URL).

export interface MediaInfo {
  size: number;
  mime: MediaMime;
}

export interface MediaStore {
  /** Guarda os bytes (já conferidos por quem chama) e devolve a chave. */
  save(data: Buffer, mime: MediaMime): Promise<string>;
  /** Tamanho e tipo, sem ler o arquivo todo. null se não existe (apagado, expirado ou chave inventada). */
  info(key: string): Promise<MediaInfo | null>;
  /** Lê de `start` até `end` (inclusive), para os pedidos de trecho (Range) dos vídeos. */
  read(key: string, start: number, end: number): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
  /** Soma dos tamanhos de tudo o que está guardado. */
  totalBytes(): Promise<number>;
  /**
   * Faxina: apaga o que nenhuma mensagem usa mais (só se tiver mais de `unusedOlderThanMs`, pois um envio em andamento
   * ainda não foi ligado à mensagem) e o que passou do prazo de guarda (`retentionMs`, 0 = sem prazo). Devolve quantos apagou.
   */
  sweep(inUse: Set<string>, options: { unusedOlderThanMs: number; retentionMs: number }, now?: number): Promise<number>;
}

const newKey = () => randomBytes(16).toString("hex");

/** Arquivos soltos em `<dataDir>/chat-media/<chave>.bin`. O tipo é lido dos bytes, então não há nada mais para guardar. */
export async function openFileMediaStore(dataDir: string): Promise<MediaStore> {
  const dir = path.join(dataDir, "chat-media");
  await mkdir(dir, { recursive: true });
  const fileOf = (key: string) => path.join(dir, `${key}.bin`);

  return {
    async save(data, mime) {
      void mime;
      const key = newKey();
      // Grava num arquivo temporário e renomeia: nunca fica um vídeo pela metade.
      const temp = `${fileOf(key)}.tmp`;
      await writeFile(temp, data);
      await rename(temp, fileOf(key));
      return key;
    },

    async info(key) {
      if (!isMediaKey(key)) return null;
      try {
        const info = await stat(fileOf(key));
        const handle = await open(fileOf(key), "r");
        try {
          const head = Buffer.alloc(64);
          const { bytesRead } = await handle.read(head, 0, 64, 0);
          const detected = detectMedia(head.subarray(0, bytesRead));
          return detected ? { size: info.size, mime: detected.mime } : null;
        } finally {
          await handle.close();
        }
      } catch {
        return null;
      }
    },

    async read(key, start, end) {
      if (!isMediaKey(key)) return null;
      try {
        const handle = await open(fileOf(key), "r");
        try {
          const buffer = Buffer.alloc(end - start + 1);
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, start);
          return buffer.subarray(0, bytesRead);
        } finally {
          await handle.close();
        }
      } catch {
        return null;
      }
    },

    async remove(key) {
      if (!isMediaKey(key)) return;
      await rm(fileOf(key), { force: true });
    },

    async totalBytes() {
      let total = 0;
      for (const name of await readdir(dir)) {
        const info = await stat(path.join(dir, name)).catch(() => null);
        if (info) total += info.size;
      }
      return total;
    },

    async sweep(inUse, { unusedOlderThanMs, retentionMs }, now = Date.now()) {
      let removed = 0;
      for (const name of await readdir(dir)) {
        const match = /^([a-f0-9]{32})\.(bin|bin\.tmp)$/.exec(name);
        if (!match) continue;
        const info = await stat(path.join(dir, name)).catch(() => null);
        if (!info) continue;
        const age = now - info.mtimeMs;
        const unused = !inUse.has(match[1]) && age >= unusedOlderThanMs;
        const expired = retentionMs > 0 && age >= retentionMs;
        if (!unused && !expired) continue;
        await rm(path.join(dir, name), { force: true });
        removed += 1;
      }
      return removed;
    },
  };
}

/** Arquivos na tabela `chat_media` do Postgres (criada em `ensureSchema`). Os trechos saem com `substring`, sem ler o vídeo todo. */
export function openPgMediaStore(pool: SqlPool): MediaStore {
  return {
    async save(data, mime) {
      const key = newKey();
      await pool.query("INSERT INTO chat_media (key, mime, size, data) VALUES ($1, $2, $3, $4)", [key, mime, data.length, data]);
      return key;
    },

    async info(key) {
      if (!isMediaKey(key)) return null;
      const result = await pool.query("SELECT mime, size FROM chat_media WHERE key = $1", [key]);
      const row = result.rows[0];
      return row ? { size: Number(row.size), mime: String(row.mime) as MediaMime } : null;
    },

    async read(key, start, end) {
      if (!isMediaKey(key)) return null;
      // `substring(bytea from posição for tamanho)` conta a partir de 1.
      const result = await pool.query("SELECT substring(data from $2::int for $3::int) AS part FROM chat_media WHERE key = $1", [key, start + 1, end - start + 1]);
      const part = result.rows[0]?.part;
      return Buffer.isBuffer(part) ? part : null;
    },

    async remove(key) {
      if (!isMediaKey(key)) return;
      await pool.query("DELETE FROM chat_media WHERE key = $1", [key]);
    },

    async totalBytes() {
      const result = await pool.query("SELECT COALESCE(SUM(size), 0) AS total FROM chat_media");
      return Number(result.rows[0]?.total ?? 0);
    },

    async sweep(inUse, { unusedOlderThanMs, retentionMs }, now = Date.now()) {
      const result = await pool.query("SELECT key, EXTRACT(EPOCH FROM created_at) * 1000 AS created FROM chat_media");
      const doomed: string[] = [];
      for (const row of result.rows) {
        const key = String(row.key);
        const age = now - Number(row.created);
        const unused = !inUse.has(key) && age >= unusedOlderThanMs;
        const expired = retentionMs > 0 && age >= retentionMs;
        if (unused || expired) doomed.push(key);
      }
      if (doomed.length === 0) return 0;
      await pool.query("DELETE FROM chat_media WHERE key = ANY($1::text[])", [doomed]);
      return doomed.length;
    },
  };
}

let current: MediaStore | null = null;

export function setMediaStore(store: MediaStore): MediaStore {
  current = store;
  return store;
}

export function getMediaStore(): MediaStore {
  if (!current) throw new Error("O armazenamento de mídia ainda não foi iniciado.");
  return current;
}
