// Mensagens diretas: uma conversa por par de amigos, com a id "dm:<idA>:<idB>" (as duas ids em ordem alfabética).
// As mensagens usam o mesmo armazenamento e as mesmas rotas dos canais; aqui ficam a id, a regra de acesso e os contadores.

import type { DbStore } from "../storage/database.js";
import type { DmState } from "../storage/types.js";
import { areFriends, hasBlocked, shareGroup } from "./friends.js";

const DM_ID = /^dm:(usr_[0-9a-f]{16}):(usr_[0-9a-f]{16})$/;
const PREVIEW_CHARS = 80;

/** A id da conversa entre duas pessoas (a mesma, não importa quem pergunta). */
export function dmChannelId(x: string, y: string): string {
  return x < y ? `dm:${x}:${y}` : `dm:${y}:${x}`;
}

/** Os dois ids de uma conversa direta, ou null se `channelId` não tem esse formato (ou está fora de ordem). */
export function parseDmChannel(channelId: string): [string, string] | null {
  const match = DM_ID.exec(channelId);
  return match && match[1] < match[2] ? [match[1], match[2]] : null;
}

export function isDmChannel(channelId: string): boolean {
  return parseDmChannel(channelId) !== null;
}

/** Quantas mensagens quem não é amigo pode mandar antes de a outra pessoa aceitar. */
export const DM_REQUEST_LIMIT = 3;

/**
 * Como `subjectId` se relaciona com uma conversa direta:
 *  - "friends": são amigos agora (conversa completa);
 *  - "accepted": a solicitação de mensagem foi aceita (conversa completa, sem ser amigos);
 *  - "new": não são amigos, dividem uma constelação e ainda não há conversa: a primeira mensagem cria a solicitação;
 *  - "pending-sender": mandou a solicitação e espera (só texto, até DM_REQUEST_LIMIT mensagens);
 *  - "pending-receiver": recebeu a solicitação (lê; responder aceita);
 *  - "declined": quem mandou foi recusado (lê o que mandou, mas não escreve mais).
 */
export type DmMode = "friends" | "accepted" | "new" | "pending-sender" | "pending-receiver" | "declined";

export interface DmAccess {
  peerId: string;
  mode: DmMode;
  /** Mensagens que quem manda a solicitação já enviou (só em "pending-sender"). */
  sent: number;
}

/**
 * O acesso de `subjectId` à conversa, ou null se ela "não existe" para ele: não é um dos dois, a outra conta não existe,
 * há bloqueio (de qualquer lado, sem avisar ninguém), a solicitação foi recusada (do lado de quem recusou) ou não são amigos
 * nem dividem constelação.
 */
export function dmAccess(db: DbStore, subjectId: string, channelId: string): DmAccess | null {
  const pair = parseDmChannel(channelId);
  if (!pair || !pair.includes(subjectId)) return null;
  const peerId = pair[0] === subjectId ? pair[1] : pair[0];
  const data = db.get();
  if (!data.users.some((u) => u.id === peerId)) return null;
  if (hasBlocked(db, subjectId, peerId) || hasBlocked(db, peerId, subjectId)) return null;
  if (areFriends(db, subjectId, peerId)) return { peerId, mode: "friends", sent: 0 };
  const request = data.dms[channelId]?.request;
  if (request) {
    if (request.status === "accepted") return { peerId, mode: "accepted", sent: 0 };
    if (request.status === "declined") return request.from === subjectId ? { peerId, mode: "declined", sent: request.sent } : null;
    return request.from === subjectId ? { peerId, mode: "pending-sender", sent: request.sent } : { peerId, mode: "pending-receiver", sent: request.sent };
  }
  return shareGroup(db, subjectId, peerId) ? { peerId, mode: "new", sent: 0 } : null;
}

function emptyState(): DmState {
  return { lastId: 0, lastAt: 0, lastAuthorId: "", lastBody: "", unread: {}, reads: {} };
}

export function previewOf(body: string): string {
  const oneLine = body.replace(/\s+/g, " ").trim();
  return oneLine.length > PREVIEW_CHARS ? `${oneLine.slice(0, PREVIEW_CHARS - 1)}…` : oneLine;
}

/** Uma mensagem nova: vira a última da conversa e conta como não lida para o outro lado. */
export async function recordDmMessage(
  db: DbStore,
  channelId: string,
  message: { id: number; authorId: string; peerId: string; body: string; createdAt: number },
  mode: DmMode = "friends"
): Promise<void> {
  await db.update((data) => {
    const state = (data.dms[channelId] ??= emptyState());
    if (mode === "new" || mode === "pending-sender") {
      // A primeira mensagem entre quem não é amigo cria a solicitação; as seguintes (até o limite) só contam.
      state.request ??= { from: message.authorId, to: message.peerId, status: "pending", sent: 0, at: message.createdAt };
      state.request.sent += 1;
    } else if (mode === "pending-receiver" && state.request?.status === "pending") {
      // Quem recebeu a solicitação respondeu: aceitou.
      state.request.status = "accepted";
    }
    state.lastId = message.id;
    state.lastAt = message.createdAt;
    state.lastAuthorId = message.authorId;
    state.lastBody = previewOf(message.body);
    state.unread[message.peerId] = (state.unread[message.peerId] ?? 0) + 1;
    // Quem escreveu já está vendo a conversa.
    state.unread[message.authorId] = 0;
    state.reads[message.authorId] = message.id;
  });
}

/** A pessoa abriu (ou está com aberta) a conversa: zera as não lidas dela. */
export async function markDmRead(db: DbStore, channelId: string, subjectId: string): Promise<void> {
  const state = db.get().dms[channelId];
  if (!state || ((state.unread[subjectId] ?? 0) === 0 && (state.reads[subjectId] ?? 0) >= state.lastId)) return;
  await db.update((data) => {
    const current = data.dms[channelId];
    if (!current) return;
    current.unread[subjectId] = 0;
    current.reads[subjectId] = current.lastId;
  });
}

/**
 * Uma mensagem foi apagada: ajusta os contadores. `latest` é a mensagem mais nova que sobrou (ou null se a conversa ficou vazia).
 */
export async function recordDmRemoval(
  db: DbStore,
  channelId: string,
  removed: { id: number; authorId: string; peerId: string },
  latest: { id: number; authorId: string; body: string; createdAt: number } | null
): Promise<void> {
  await db.update((data) => {
    const state = data.dms[channelId];
    if (!state) return;
    // Se o outro lado ainda não tinha visto a mensagem apagada, ela deixa de contar.
    if (removed.id > (state.reads[removed.peerId] ?? 0)) {
      state.unread[removed.peerId] = Math.max(0, (state.unread[removed.peerId] ?? 0) - 1);
    }
    if (latest) {
      state.lastId = latest.id;
      state.lastAt = latest.createdAt;
      state.lastAuthorId = latest.authorId;
      state.lastBody = previewOf(latest.body);
    } else if (state.request) {
      // A conversa ficou vazia, mas a solicitação (e o contador dela) continua: apagar e escrever de novo não zera o limite.
      state.lastId = 0;
      state.lastAt = 0;
      state.lastAuthorId = "";
      state.lastBody = "";
    } else {
      delete data.dms[channelId];
    }
  });
}

/** Quem recebeu a solicitação de mensagem aceita ou recusa. Devolve false se não havia solicitação pendente para ela. */
export async function answerDmRequest(db: DbStore, receiverId: string, channelId: string, accept: boolean): Promise<boolean> {
  const request = db.get().dms[channelId]?.request;
  if (!request || request.status !== "pending" || request.to !== receiverId) return false;
  await db.update((data) => {
    const state = data.dms[channelId];
    if (!state?.request) return;
    state.request.status = accept ? "accepted" : "declined";
    if (!accept) {
      state.unread[receiverId] = 0;
      state.reads[receiverId] = state.lastId;
    }
  });
  return true;
}

export function dmState(db: DbStore, channelId: string): DmState | null {
  return db.get().dms[channelId] ?? null;
}
