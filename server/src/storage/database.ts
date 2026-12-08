import path from "node:path";
import { openJsonStore, type JsonStore } from "./jsonStore.js";
import { emptyDatabase, type Database } from "./types.js";

export type DbStore = JsonStore<Database>;

let instance: DbStore | null = null;

/** Abre o banco (um arquivo `db.json` dentro de `dataDir`). Chame uma vez ao iniciar o servidor. */
export async function initDatabase(dataDir: string): Promise<DbStore> {
  instance = await openJsonStore(path.join(dataDir, "db.json"), emptyDatabase);
  return instance;
}

export function getDb(): DbStore {
  if (!instance) {
    throw new Error("O banco de dados ainda não foi iniciado.");
  }
  return instance;
}
