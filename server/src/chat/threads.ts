// Tópicos (threads) dos canais de texto das constelações. Um tópico nasce de uma mensagem do canal (a "origem") e vive nela:
// o título e a contagem ficam em `StoredMessage.thread`, e as respostas são mensagens comuns do mesmo canal com `threadId` =
// id da origem. Escrever num tópico usa as funções de sempre (postMessage/postSticker/postMedia com `threadId`).
//
// Regras: quem escreve no canal abre tópico e responde; tópico arquivado (à mão ou por 24 h sem resposta) é só leitura;
// arquivar, reabrir e renomear: quem abriu o tópico ou quem modera o canal (a permissão de moderar mensagens). Não há tópico em
// conversa direta. Apagar a origem apaga o tópico todo.

import type { DbStore } from "../storage/database.js";
import { accessFor, authorNameOf, CHAT_LIMITS, toMessageView, type ChatError, type ChatMessageView, type ChatResult } from "./chat.js";
import type { MessageStore, StoredMessage, ThreadMeta } from "./store.js";
import { renamedTitle, summarizeThread, threadTitle, type ThreadSummary } from "./threadState.js";

/** Um tópico como o app recebe: os dados dele e a mensagem de origem. */
export interface ThreadView extends ThreadSummary {
  /** O id da mensagem de origem (é também o id do tópico). */
  id: number;
  channelId: string;
  groupId: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  parent: ChatMessageView;
}

const fail = (error: ChatError): { ok: false; error: ChatError } => ({ ok: false, error });
const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });

/** A origem como tópico. `parent` precisa ter `thread`. */
export function threadViewOf(db: DbStore, parent: StoredMessage & { thread: ThreadMeta }, now: number = Date.now()): ThreadView {
  const view = toMessageView(db, parent);
  return {
    ...summarizeThread(parent.thread, now),
    id: parent.id,
    channelId: parent.channelId,
    groupId: view.groupId,
    createdBy: parent.thread.createdBy,
    createdByName: authorNameOf(db, { authorId: parent.thread.createdBy, authorName: parent.authorName, channelId: parent.channelId }),
    createdAt: parent.thread.createdAt,
    parent: view,
  };
}

const hasThread = (m: StoredMessage | null): m is StoredMessage & { thread: ThreadMeta } => !!m && !!m.thread && !m.threadId;

/** Abre um tópico a partir de uma mensagem do canal. Quem pode escrever no canal pode abrir. */
export async function createThread(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  messageId: number,
  rawTitle: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ recipients: string[]; thread: ThreadView }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (access.peerId) return fail("no-threads");
  if (!access.canSend) return fail("no-permission");
  if (access.timeoutUntil !== null && access.timeoutUntil > now) return fail("timeout");
  const message = await store.get(channelId, messageId);
  if (!message) return fail("not-found");
  if (message.threadId) return fail("bad-thread");
  if (message.thread) return fail("thread-exists");
  const thread: ThreadMeta = { title: threadTitle(rawTitle, message.body), createdBy: subjectId, createdAt: now, lastAt: now, replies: 0, archivedAt: null };
  const saved = await store.patch(channelId, messageId, { thread });
  if (!saved || !hasThread(saved)) return fail("not-found");
  return ok({ recipients: access.recipients, thread: threadViewOf(db, saved, now) });
}

/** Os tópicos do canal, do que teve resposta mais recentemente para o mais antigo. `state` filtra por ativos ou arquivados. */
export async function listThreads(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  state: "active" | "archived" | "all" = "all",
  now: number = Date.now()
): Promise<ChatResult<ThreadView[]>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (access.peerId) return fail("no-threads");
  const views = (await store.threads(channelId)).filter(hasThread).map((m) => threadViewOf(db, m, now));
  return ok(state === "all" ? views : views.filter((v) => v.archived === (state === "archived")));
}

export interface ThreadPage {
  thread: ThreadView;
  messages: ChatMessageView[];
  hasMore: boolean;
}

/** Um tópico e as respostas dele (mesma paginação do canal: `before` carrega o histórico, `after` recupera o que passou). */
export async function readThread(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  threadId: number,
  options: { before?: number; after?: number; limit?: number },
  now: number = Date.now()
): Promise<ChatResult<ThreadPage>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (access.peerId) return fail("no-threads");
  const parent = await store.get(channelId, threadId);
  if (!hasThread(parent)) return fail("bad-thread");
  const limit = Math.min(CHAT_LIMITS.maxPageSize, Math.max(1, Math.floor(options.limit ?? CHAT_LIMITS.pageSize)));
  const page = await store.list(channelId, { before: options.before, after: options.after, limit, threadId });
  return ok({ thread: threadViewOf(db, parent, now), messages: page.messages.map((m) => toMessageView(db, m, subjectId)), hasMore: page.hasMore });
}

/**
 * Arquiva, reabre ou renomeia. Quem abriu o tópico ou quem modera o canal. Reabrir recomeça as 24 h. Mudar para o estado
 * em que já está não faz nada (e não gera aviso).
 */
export async function updateThread(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  threadId: number,
  changes: { archived?: unknown; title?: unknown },
  now: number = Date.now()
): Promise<ChatResult<{ recipients: string[]; thread: ThreadView; changed: boolean }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (access.peerId) return fail("no-threads");
  const parent = await store.get(channelId, threadId);
  if (!hasThread(parent)) return fail("bad-thread");
  if (parent.thread.createdBy !== subjectId && !access.canPin) return fail("forbidden");

  let next: ThreadMeta = { ...parent.thread };
  const wasArchived = summarizeThread(parent.thread, now).archived;
  if (typeof changes.archived === "boolean") {
    if (changes.archived && !wasArchived) next = { ...next, archivedAt: now };
    else if (!changes.archived && wasArchived) next = { ...next, archivedAt: null, lastAt: now };
  }
  if (changes.title !== undefined) {
    const title = renamedTitle(changes.title);
    if (!title) return fail("empty");
    next = { ...next, title };
  }
  if (next.title === parent.thread.title && next.archivedAt === parent.thread.archivedAt && next.lastAt === parent.thread.lastAt) {
    return ok({ recipients: access.recipients, thread: threadViewOf(db, parent, now), changed: false });
  }
  const saved = await store.patch(channelId, threadId, { thread: next });
  if (!saved || !hasThread(saved)) return fail("bad-thread");
  return ok({ recipients: access.recipients, thread: threadViewOf(db, saved, now), changed: true });
}
