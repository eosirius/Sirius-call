// Mensagens diretas: uma conversa por par de amigos, com a id "dm:<idA>:<idB>" (as duas ids em ordem alfabética).
// As mensagens usam o mesmo armazenamento e as mesmas rotas dos canais; aqui ficam a id, a regra de acesso e os contadores.

import type { DbStore } from "../storage/database.js";
import type { DmState } from "../storage/types.js";
import { areFriends } from "./friends.js";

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

/**
 * Quem é o outro lado, se `subjectId` pode usar esta conversa: precisa ser um dos dois e os dois precisam ser amigos agora.
 * Para qualquer outra pessoa a conversa "não existe".
 */
export function dmPeer(db: DbStore, subjectId: string, channelId: string): string | null {
  const pair = parseDmChannel(channelId);
  if (!pair || !pair.includes(subjectId)) return null;
  const peer = pair[0] === subjectId ? pair[1] : pair[0];
  return areFriends(db, subjectId, peer) ? peer : null;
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
  message: { id: number; authorId: string; peerId: string; body: string; createdAt: number }
): Promise<void> {
  await db.update((data) => {
    const state = (data.dms[channelId] ??= emptyState());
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
    } else {
      delete data.dms[channelId];
    }
  });
}

export function dmState(db: DbStore, channelId: string): DmState | null {
  return db.get().dms[channelId] ?? null;
}
