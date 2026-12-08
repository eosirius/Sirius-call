import path from "node:path";
import { openJsonStore, type JsonStore } from "./jsonStore.js";
import { openPgStore } from "./pgStore.js";
import type { SqlPool } from "./sql.js";
import { emptyDatabase, type Database } from "./types.js";

export type DbStore = JsonStore<Database>;

let instance: DbStore | null = null;

/** Abre o banco em um arquivo `db.json` dentro de `dataDir` (modo local, sem `DATABASE_URL`). */
export async function initDatabase(dataDir: string): Promise<DbStore> {
  instance = await openJsonStore(path.join(dataDir, "db.json"), emptyDatabase);
  return instance;
}

/** Abre o banco no Postgres (modo nuvem, com `DATABASE_URL`). */
export async function initPgDatabase(pool: SqlPool): Promise<DbStore> {
  instance = await openPgStore(pool, emptyDatabase);
  return instance;
}

export function getDb(): DbStore {
  if (!instance) {
    throw new Error("O banco de dados ainda não foi iniciado.");
  }
  return instance;
}
