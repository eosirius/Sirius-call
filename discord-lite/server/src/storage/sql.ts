/**
 * Conexão com o Postgres (Neon, Supabase, ou qualquer outro) e as tabelas do app.
 *
 * O resto do servidor só enxerga `SqlPool`, uma interface mínima (`query` e `end`). Assim
 * os testes usam um banco de mentira e só este arquivo conhece a biblioteca `pg`.
 */

export interface SqlResult {
  rows: Record<string, unknown>[];
  rowCount: number | null;
}

export interface SqlPool {
  query(text: string, params?: unknown[]): Promise<SqlResult>;
  end(): Promise<void>;
}

/** O que usamos da biblioteca `pg` (tipado à mão para não depender do formato exato dela). */
interface PgPool extends SqlPool {
  on(event: "error", listener: (err: Error) => void): unknown;
}
interface PgModule {
  Pool: new (config: Record<string, unknown>) => PgPool;
}

/** Erros de rede/conexão que costumam passar sozinhos (ex.: o Neon acordando depois de ficar parado). */
const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "ENOTFOUND",
  "EAI_AGAIN",
  "57P01", // administrator_shutdown
  "57P02", // crash_shutdown
  "57P03", // cannot_connect_now (banco iniciando)
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
]);

export function isTransientDbError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const code = "code" in err ? String(err.code) : "";
  if (TRANSIENT_CODES.has(code)) return true;
  const message = "message" in err ? String(err.message) : "";
  return /connection terminated|connection timeout|timeout exceeded when trying to connect|ECONNRESET/i.test(
    message
  );
}

/**
 * Repete a consulta quando a conexão cai ou o banco ainda está acordando.
 * Todas as consultas do app podem ser repetidas sem efeito colateral (gravar por cima, apagar, inserir se não existe).
 */
export function withRetry(pool: SqlPool, delaysMs: number[] = [500, 2000, 5000]): SqlPool {
  return {
    async query(text, params) {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await pool.query(text, params);
        } catch (err) {
          if (attempt >= delaysMs.length || !isTransientDbError(err)) throw err;
          await new Promise((resolve) => setTimeout(resolve, delaysMs[attempt]));
        }
      }
    },
    end: () => pool.end(),
  };
}

/** Dá um prazo para uma etapa: se passar dele, falha com a mensagem em vez de ficar parada sem dizer nada. */
export function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** Explica em português, para o log, por que não deu para usar o banco (nunca inclui o endereço, que tem a senha). */
export function explainDbError(err: unknown): string {
  const code = typeof err === "object" && err !== null && "code" in err ? String(err.code) : "";
  const message = err instanceof Error ? err.message : String(err);
  const hints: Record<string, string> = {
    "28P01": "usuário ou senha recusados: copie a connection string de novo no painel do banco",
    "28000": "usuário ou senha recusados: copie a connection string de novo no painel do banco",
    "3D000": "o nome do banco no final do endereço não existe",
    ENOTFOUND: "o servidor do banco não foi encontrado: confira o endereço (a parte depois do @)",
    EAI_AGAIN: "o servidor do banco não foi encontrado: confira o endereço (a parte depois do @)",
    ETIMEDOUT: "o banco não respondeu a tempo",
    ECONNREFUSED: "o banco recusou a conexão: confira o endereço e a porta",
    SELF_SIGNED_CERT_IN_CHAIN: "problema no certificado de segurança do banco",
  };
  const hint = hints[code] ?? (/timeout/i.test(message) ? "o banco não respondeu a tempo" : "");
  return `${message}${code ? ` [${code}]` : ""}${hint ? `. Dica: ${hint}.` : ""}`;
}

/** Texto seguro para o log: só o servidor e o nome do banco, nunca usuário ou senha. */
export function describeDatabase(url: string): string {
  try {
    const parsed = new URL(url);
    const name = parsed.pathname.replace(/^\//, "");
    return name ? `${parsed.hostname} (banco ${name})` : parsed.hostname;
  } catch {
    return "(endereço inválido)";
  }
}

/** Abre o pool de conexões. A biblioteca `pg` só é carregada quando `DATABASE_URL` existe. */
export async function connectPostgres(url: string): Promise<SqlPool> {
  const loaded = (await import("pg")) as unknown as { default?: PgModule } & Partial<PgModule>;
  const Pool = loaded.default?.Pool ?? loaded.Pool;
  if (!Pool) throw new Error('A biblioteca "pg" não foi encontrada. Rode "npm install" na raiz do projeto.');

  const config: Record<string, unknown> = {
    connectionString: url,
    max: 4,
    // Fecha conexões paradas depressa: o Neon dorme sozinho quando ninguém usa (economiza a cota grátis).
    idleTimeoutMillis: 10_000,
    // Dá tempo de o Neon acordar na primeira consulta depois de parado.
    connectionTimeoutMillis: 20_000,
    keepAlive: true,
  };
  // Bancos na nuvem exigem conexão cifrada. Se o endereço não disser nada, ciframos (menos em localhost).
  try {
    const parsed = new URL(url);
    const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname);
    if (!parsed.searchParams.has("sslmode") && !parsed.searchParams.has("ssl") && !local) {
      config.ssl = true;
    }
  } catch {
    // endereço estranho: a própria biblioteca reclama com uma mensagem melhor
  }

  const pool = new Pool(config);
  // Sem este ouvinte, uma conexão ociosa derrubada pelo servidor derrubaria o processo inteiro.
  pool.on("error", (err) => console.warn("Banco de dados: conexão ociosa encerrada:", err.message));
  return withRetry(pool);
}

/** Cria as tabelas que faltam. Pode rodar a cada início. */
export async function ensureSchema(pool: SqlPool): Promise<void> {
  // Contas, sessões, grupos e convites: um documento só (veja pgStore.ts).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_state (
      key        text PRIMARY KEY,
      value      jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
  // Fotos de perfil (até 64 KB cada).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS photos (
      key        text PRIMARY KEY,
      data       bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  // Mensagens de texto dos canais (o servidor guarda só as 500 mais recentes de cada um).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id          bigserial PRIMARY KEY,
      channel_id  text NOT NULL,
      author_id   text NOT NULL,
      author_name text NOT NULL,
      body        text NOT NULL,
      created_at  bigint NOT NULL
    )`);
  await pool.query("CREATE INDEX IF NOT EXISTS messages_channel_idx ON messages (channel_id, id)");
  // Foto/vídeo e figurinha nas mensagens (colunas opcionais: mensagens antigas ficam como estão).
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment jsonb");
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS sticker text");
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS reactions jsonb");
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to jsonb");
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at bigint");
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_at bigint");
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_by text");
  // Tópicos (threads): `thread_id` nas respostas (id da mensagem de origem) e `thread` (jsonb) na mensagem de origem.
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS thread_id bigint");
  await pool.query("ALTER TABLE messages ADD COLUMN IF NOT EXISTS thread jsonb");
  await pool.query("CREATE INDEX IF NOT EXISTS messages_thread_idx ON messages (channel_id, thread_id, id)");
  // Arquivos de foto e vídeo das mensagens (o tamanho máximo vem de CHAT_IMAGE_MAX_MB e CHAT_VIDEO_MAX_MB).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chat_media (
      key        text PRIMARY KEY,
      mime       text NOT NULL,
      size       integer NOT NULL,
      data       bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
}
