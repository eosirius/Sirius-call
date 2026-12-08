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
    ...(input.avatar ? { avatar: input.avatar } : {}),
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
