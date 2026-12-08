import type { JsonStore } from "./jsonStore.js";
import type { SqlPool } from "./sql.js";

const STATE_KEY = "db";

/**
 * Mesmo contrato do `JsonStore`, mas guardando no Postgres.
 *
 * Os dados continuam na memória (leituras instantâneas, sem ir ao banco) e cada alteração
 * grava o documento inteiro na linha `app_state` (jsonb). Para o tamanho de um grupo de
 * amigos isso é leve e mantém as regras do servidor exatamente como estão.
 * Serve para UMA instância do servidor (o plano grátis do Render é uma só).
 */
export async function openPgStore<T extends object>(
  pool: SqlPool,
  createDefaults: () => T
): Promise<JsonStore<T>> {
  let data: T = createDefaults();

  const found = await pool.query("SELECT value FROM app_state WHERE key = $1", [STATE_KEY]);
  if (found.rows.length > 0) {
    let value: unknown = found.rows[0].value;
    if (typeof value === "string") value = JSON.parse(value);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      // Melhor parar do que sobrescrever, por engano, dados que só estão com algum problema.
      throw new Error("O documento salvo no banco (tabela app_state) não é um objeto JSON. Verifique-o antes de continuar.");
    }
    // Coleções novas (versões futuras) entram vazias em vez de faltarem.
    data = { ...createDefaults(), ...(value as Partial<T>) };
  }

  async function write(): Promise<void> {
    // Serializa só agora: se várias alterações esperaram na fila, vai tudo numa gravação.
    const json = JSON.stringify(data);
    await pool.query(
      `INSERT INTO app_state (key, value, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [STATE_KEY, json]
    );
  }

  // Gravações em fila, uma de cada vez. `waiting` é a gravação que ainda não começou:
  // alterações que chegam enquanto ela espera aproveitam a mesma gravação.
  let tail: Promise<void> = Promise.resolve();
  let waiting: Promise<void> | null = null;

  function schedule(): Promise<void> {
    if (waiting) return waiting;
    const run = tail.then(() => {
      waiting = null;
      return write();
    });
    waiting = run;
    tail = run.catch(() => undefined); // uma falha não trava as próximas gravações
    return run;
  }

  return {
    get: () => data,
    update<R>(mutator: (current: T) => R): Promise<R> {
      const result = mutator(data);
      return schedule().then(() => result);
    },
    flush: () => tail,
  };
}
