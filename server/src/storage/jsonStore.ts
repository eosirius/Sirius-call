import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Armazenamento simples em um arquivo JSON, com os dados mantidos em memória.
 *
 * Serve bem para um grupo de amigos. Todo o resto do servidor fala só com esta interface,
 * então trocar por SQLite ou Postgres no futuro não exige mexer nas rotas.
 */
export interface JsonStore<T> {
  /** Os dados atuais. Não altere diretamente: use `update`. */
  get(): T;
  /**
   * Altera os dados e grava o arquivo. A função roda de forma síncrona (sem risco de duas
   * alterações se misturarem) e o resultado dela é devolvido depois que a gravação termina.
   */
  update<R>(mutator: (data: T) => R): Promise<R>;
  /** Espera as gravações pendentes terminarem (usado ao desligar o servidor). */
  flush(): Promise<void>;
}

function isNotFound(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "ENOENT";
}

export async function openJsonStore<T extends object>(
  filePath: string,
  createDefaults: () => T
): Promise<JsonStore<T>> {
  let data: T = createDefaults();

  try {
    const raw = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("o conteúdo não é um objeto JSON");
    }
    // Coleções novas (adicionadas em versões futuras) entram vazias em vez de faltarem.
    data = { ...createDefaults(), ...(parsed as Partial<T>) };
  } catch (err) {
    if (!isNotFound(err)) {
      // Melhor parar do que sobrescrever, por engano, um arquivo que só está com algum problema.
      const reason = err instanceof Error ? err.message : String(err);
      throw new Error(`Não foi possível ler ${filePath}: ${reason}. Corrija ou apague o arquivo.`);
    }
    // Arquivo ainda não existe: primeira execução.
  }

  // Gravações em fila: uma de cada vez, sempre na ordem.
  let writeChain: Promise<void> = Promise.resolve();

  async function persist(): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
    // Grava num arquivo temporário e troca de nome: se o programa cair no meio, o arquivo bom continua intacto.
    const tmpPath = `${filePath}.tmp`;
    await writeFile(tmpPath, JSON.stringify(data, null, 2), "utf8");
    await rename(tmpPath, filePath);
  }

  return {
    get: () => data,
    update<R>(mutator: (current: T) => R): Promise<R> {
      const result = mutator(data);
      const done = writeChain.then(persist);
      writeChain = done.catch(() => undefined); // uma falha não trava as próximas gravações
      return done.then(() => result);
    },
    flush: () => writeChain,
  };
}
