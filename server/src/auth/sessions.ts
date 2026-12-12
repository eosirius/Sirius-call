import { createHash, randomBytes } from "node:crypto";
import type { DbStore } from "../storage/database.js";
import type { SessionRecord } from "../storage/types.js";

const HOUR = 60 * 60 * 1000;

/** Quanto tempo cada tipo de sessão dura. Convidado é temporário de propósito. */
export const SESSION_TTL_MS = {
  user: 30 * 24 * HOUR,
  guest: 12 * HOUR,
} as const;

/** Máximo de sessões abertas por pessoa (celular, PC, abas). As mais antigas são descartadas. */
const MAX_SESSIONS_PER_SUBJECT = 20;

export interface NewSession {
  kind: SessionRecord["kind"];
  subjectId: string;
  displayName: string;
  /** Avatar de convidado (um boneco de Órion escolhido na entrada). */
  avatar?: string | null;
  /** De onde a pessoa entrou (só para ela reconhecer a sessão na lista). */
  userAgent?: string;
  ipHint?: string;
}

/** Prefixo do id de quem entrou como convidado (ex.: "gst_3fa9..."). */
export const GUEST_ID_PREFIX = "gst";

export function isGuestId(id: string): boolean {
  return id.startsWith(`${GUEST_ID_PREFIX}_`);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Cria um id novo e imprevisível, com um prefixo que ajuda a ler o arquivo (ex.: "usr_3fa9..."). */
export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

/** Cria uma sessão e devolve o token (que só existe aqui: no arquivo fica apenas o hash dele). */
export async function createSession(
  db: DbStore,
  input: NewSession,
  ttlMs: number,
  now: number = Date.now()
): Promise<{ token: string; session: SessionRecord }> {
  const token = randomBytes(32).toString("base64url");
  const session: SessionRecord = {
    tokenHash: hashToken(token),
    kind: input.kind,
    subjectId: input.subjectId,
    displayName: input.displayName,
    createdAt: now,
    expiresAt: now + ttlMs,
    lastSeenAt: now,
    ...(input.avatar ? { avatar: input.avatar } : {}),
    ...(input.userAgent ? { userAgent: input.userAgent.slice(0, 300) } : {}),
    ...(input.ipHint ? { ipHint: input.ipHint.slice(0, 45) } : {}),
  };

  await db.update((data) => {
    // Faxina: remove sessões vencidas.
    data.sessions = data.sessions.filter((s) => s.expiresAt > now);

    // Limita quantas sessões a mesma pessoa mantém.
    const mine = data.sessions.filter((s) => s.subjectId === input.subjectId);
    if (mine.length >= MAX_SESSIONS_PER_SUBJECT) {
      const drop = new Set(
        mine
          .sort((a, b) => a.createdAt - b.createdAt)
          .slice(0, mine.length - MAX_SESSIONS_PER_SUBJECT + 1)
          .map((s) => s.tokenHash)
      );
      data.sessions = data.sessions.filter((s) => !drop.has(s.tokenHash));
    }

    data.sessions.push(session);
  });

  return { token, session };
}

/** Procura a sessão de um token. Devolve null se não existe ou já venceu. */
export function findSession(db: DbStore, token: string, now: number = Date.now()): SessionRecord | null {
  const tokenHash = hashToken(token);
  const session = db.get().sessions.find((s) => s.tokenHash === tokenHash);
  return session && session.expiresAt > now ? session : null;
}

/** Encerra a sessão de um token (sair da conta). */
export async function deleteSession(db: DbStore, token: string): Promise<void> {
  const tokenHash = hashToken(token);
  await db.update((data) => {
    data.sessions = data.sessions.filter((s) => s.tokenHash !== tokenHash);
  });
}

/** Só atualiza "visto por último" se passou este tempo: evita gravar no banco a cada pedido. */
const TOUCH_EVERY_MS = 10 * 60 * 1000;

/** Marca que a sessão foi usada agora (no máximo a cada 10 minutos). Não espera a gravação nem falha o pedido. */
export function touchSession(db: DbStore, session: SessionRecord, now: number = Date.now()): void {
  if (now - (session.lastSeenAt ?? session.createdAt) < TOUCH_EVERY_MS) return;
  const hash = session.tokenHash;
  void db
    .update((data) => {
      const own = data.sessions.find((s) => s.tokenHash === hash);
      if (own) own.lastSeenAt = now;
    })
    .catch(() => undefined);
}

/** O id público de uma sessão (aparece na lista de sessões e serve para encerrá-la). Não dá para tirar o token dele. */
export function sessionPublicId(tokenHash: string): string {
  return tokenHash.slice(0, 16);
}

export interface SessionView {
  id: string;
  current: boolean;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  userAgent: string | null;
  ipHint: string | null;
}

/** As sessões abertas de uma conta, a atual primeiro e depois as mais recentes. */
export function listSessions(db: DbStore, subjectId: string, currentTokenHash: string, now: number = Date.now()): SessionView[] {
  return db
    .get()
    .sessions.filter((s) => s.subjectId === subjectId && s.kind === "user" && s.expiresAt > now)
    .map((s) => ({
      id: sessionPublicId(s.tokenHash),
      current: s.tokenHash === currentTokenHash,
      createdAt: s.createdAt,
      lastSeenAt: s.lastSeenAt ?? s.createdAt,
      expiresAt: s.expiresAt,
      userAgent: s.userAgent ?? null,
      ipHint: s.ipHint ?? null,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt - a.lastSeenAt);
}

/** Encerra uma sessão da conta pelo id público. Devolve false se não existe (ou é de outra pessoa). A sessão atual não se encerra por aqui. */
export async function revokeSession(db: DbStore, subjectId: string, id: string, currentTokenHash: string): Promise<"ok" | "missing" | "current"> {
  const target = db.get().sessions.find((s) => s.subjectId === subjectId && sessionPublicId(s.tokenHash) === id);
  if (!target) return "missing";
  if (target.tokenHash === currentTokenHash) return "current";
  await db.update((data) => {
    data.sessions = data.sessions.filter((s) => s.tokenHash !== target.tokenHash);
  });
  return "ok";
}

/** Encerra todas as sessões da conta, menos a atual. Devolve quantas foram encerradas. */
export async function revokeOtherSessions(db: DbStore, subjectId: string, currentTokenHash: string): Promise<number> {
  let removed = 0;
  await db.update((data) => {
    const before = data.sessions.length;
    data.sessions = data.sessions.filter((s) => s.subjectId !== subjectId || s.tokenHash === currentTokenHash);
    removed = before - data.sessions.length;
  });
  return removed;
}
