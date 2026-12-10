import { randomBytes } from "node:crypto";
import type { SqlPool } from "../storage/sql.js";
import { isPhotoKey } from "./photoKey.js";
import { detectPhotoType, photoMaxBytes, type PhotoStore } from "./photoStore.js";

/** Fotos de perfil na tabela `photos` do Postgres (mesmas regras do armazenamento em arquivos). */
export function openPgPhotoStore(pool: SqlPool): PhotoStore {
  return {
    async save(data, kind = "avatar") {
      if (data.length === 0 || data.length > photoMaxBytes(kind) || !detectPhotoType(data)) return null;
      const key = randomBytes(12).toString("hex");
      await pool.query("INSERT INTO photos (key, data) VALUES ($1, $2)", [key, data]);
      return key;
    },

    async read(key) {
      if (!isPhotoKey(key)) return null;
      const result = await pool.query("SELECT data FROM photos WHERE key = $1", [key]);
      const raw = result.rows[0]?.data;
      if (!Buffer.isBuffer(raw)) return null;
      const type = detectPhotoType(raw);
      return type ? { data: raw, type } : null;
    },

    async remove(key) {
      if (!isPhotoKey(key)) return;
      await pool.query("DELETE FROM photos WHERE key = $1", [key]);
    },

    async removeUnused(inUse, olderThanMs, now = Date.now()) {
      // Só fotos antigas: uma recém-enviada pode ainda não ter sido ligada à conta.
      const old = await pool.query("SELECT key FROM photos WHERE created_at < to_timestamp($1::double precision)", [
        (now - olderThanMs) / 1000,
      ]);
      const unused = old.rows.map((row) => String(row.key)).filter((key) => !inUse.has(key));
      if (unused.length === 0) return 0;
      await pool.query("DELETE FROM photos WHERE key = ANY($1::text[])", [unused]);
      return unused.length;
    },
  };
}
