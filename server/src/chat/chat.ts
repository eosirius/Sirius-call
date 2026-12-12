import { isGuestId } from "../auth/sessions.js";
import { dmPeer, recordDmMessage, recordDmRemoval } from "../friends/dm.js";
import { findChannelForMember, recordMessageRemoval } from "../groups/groups.js";
import { groupOfChannel, nameInGroup } from "../groups/nicknames.js";
import { can, outranks, roleOf } from "../groups/roles.js";
import { getAvatar, getBadge, getBanner, getFrame } from "../profile/profile.js";
import type { MessageAttachment } from "./media.js";
import { canUseSticker, missingForSticker, parseSticker } from "./stickers.js";
import type { DbStore } from "../storage/database.js";
import { recordMessage } from "../profile/activity.js";
import type { MessageStore, StoredMessage } from "./store.js";

/** Limites do chat: um servidor de amigos não precisa guardar nem aceitar mais do que isto. */
export const CHAT_LIMITS = {
  maxChars: 2000,
  /** Mensagens guardadas por canal; as mais antigas somem. */
  keepPerChannel: 500,
  pageSize: 50,
  maxPageSize: 100,
} as const;

/** Uma mensagem como o app recebe: com o avatar e o banner atuais de quem escreveu. */
export interface ChatMessageView {
  id: number;
  channelId: string;
  authorId: string;
  authorName: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  body: string;
  /** Foto ou vídeo anexado (null = só texto). */
  attachment: MessageAttachment | null;
  /** Figurinha (null = não é uma). */
  sticker: string | null;
  createdAt: number;
}

export type ChatError = "not-found" | "forbidden" | "empty" | "too-long" | "bad-sticker" | "locked-sticker";
export type ChatResult<T> = { ok: true; value: T } | { ok: false; error: ChatError };

const fail = (error: ChatError): { ok: false; error: ChatError } => ({ ok: false, error });
const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });

// Caracteres de controle (menos quebra de linha e tab) não têm lugar numa conversa.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** Limpa o texto digitado. Vazio ou grande demais vira erro. */
export function normalizeBody(input: unknown): ChatResult<string> {
  if (typeof input !== "string") return fail("empty");
  const text = input.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length === 0) return fail("empty");
  if (text.length > CHAT_LIMITS.maxChars) return fail("too-long");
  return ok(text);
}

/**
 * O nome de quem escreveu, lido na hora: o apelido na constelação do canal, ou o nome atual da conta (vale mesmo para
 * mensagens antigas, de antes de a pessoa trocar de nome). Convidado e conta que não existe mais ficam com o nome gravado.
 */
function authorNameOf(db: DbStore, message: StoredMessage): string {
  if (isGuestId(message.authorId)) return message.authorName;
  const account = db.get().users.find((u) => u.id === message.authorId)?.username ?? message.authorName;
  const group = groupOfChannel(db, message.channelId);
  return group ? nameInGroup(group, message.authorId, account) : account;
}

export function toMessageView(db: DbStore, message: StoredMessage): ChatMessageView {
  const who = { kind: isGuestId(message.authorId) ? ("guest" as const) : ("user" as const), subjectId: message.authorId };
  return {
    ...message,
    attachment: message.attachment ?? null,
    sticker: message.sticker ?? null,
    authorName: authorNameOf(db, message),
    avatar: getAvatar(db, who),
    banner: getBanner(db, who),
    frame: getFrame(db, who),
    badge: getBadge(db, who),
  };
}

interface Actor {
  subjectId: string;
  displayName: string;
}

/**
 * Quem pode usar um canal e o que isso permite. Canal de grupo: os membros do grupo; quem tem a permissão de moderar
 * apaga mensagens de quem tem nível MENOR que o seu (groups/roles.ts). Conversa direta (`dm:...`): só os dois amigos,
 * e cada um apaga só as próprias.
 */
export interface ChannelAccess {
  /** Quem recebe o que acontece neste canal (os eventos de tempo real). */
  recipients: string[];
  /** Esta pessoa pode apagar uma mensagem escrita por `authorId` (sem contar o caso de ser a própria autora)? */
  canModerate: (authorId: string) => boolean;
  /** Só nas conversas diretas: o outro lado. */
  peerId: string | null;
}

/** O acesso de `subjectId` ao canal, ou null se o canal "não existe" para ele. */
export function accessFor(db: DbStore, subjectId: string, channelId: string): ChannelAccess | null {
  const peerId = dmPeer(db, subjectId, channelId);
  if (peerId) return { recipients: [subjectId, peerId], canModerate: () => false, peerId };
  const found = findChannelForMember(db, subjectId, channelId);
  if (!found) return null;
  const { group } = found;
  const role = roleOf(group, subjectId);
  return {
    recipients: group.memberIds,
    // Lê o grupo no momento da pergunta; quem já saiu do grupo tem nível 0 (qualquer moderador apaga as mensagens dele).
    canModerate: (authorId) => can(role, "messages.moderate") && outranks(role, roleOf(group, authorId)),
    peerId: null,
  };
}

/** O que uma mensagem leva: texto, uma figurinha ou uma mídia (a legenda da mídia vai em `body`). */
interface Content {
  body: string;
  sticker: string | null;
  attachment: MessageAttachment | null;
}

/** O resumo curto da mensagem para a lista de conversas diretas (quem só mandou mídia ou figurinha não tem texto). */
function previewText(content: Content): string {
  if (content.body) return content.body;
  if (content.sticker) return "Figurinha";
  return content.attachment?.kind === "video" ? "Vídeo" : "Foto";
}

/** Grava a mensagem e faz o que vem junto (conquistas, não lidas das conversas diretas). Quem chama já conferiu o acesso. */
async function storeMessage(
  db: DbStore,
  store: MessageStore,
  actor: Actor,
  channelId: string,
  access: ChannelAccess,
  content: Content,
  now: number
): Promise<{ message: ChatMessageView; recipients: string[] }> {
  const stored = await store.add(
    { channelId, authorId: actor.subjectId, authorName: actor.displayName, body: content.body, attachment: content.attachment, sticker: content.sticker, createdAt: now },
    CHAT_LIMITS.keepPerChannel
  );
  // Conta a mensagem para as conquistas. Uma falha aqui não pode impedir o envio.
  await recordMessage(db, actor.subjectId, now).catch(() => undefined);
  // Conversa direta: guarda a prévia e conta como não lida para o outro lado.
  if (access.peerId) {
    await recordDmMessage(db, channelId, { id: stored.id, authorId: actor.subjectId, peerId: access.peerId, body: previewText(content), createdAt: stored.createdAt });
  }
  return { message: toMessageView(db, stored), recipients: access.recipients };
}

/** Escreve uma mensagem de texto num canal. Só membros do grupo escrevem; para quem não é, o canal "não existe". */
export async function postMessage(
  db: DbStore,
  store: MessageStore,
  actor: Actor,
  channelId: string,
  rawBody: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ message: ChatMessageView; recipients: string[] }>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  const body = normalizeBody(rawBody);
  if (!body.ok) return body;
  return ok(await storeMessage(db, store, actor, channelId, access, { body: body.value, sticker: null, attachment: null }, now));
}

/**
 * Manda uma figurinha. As livres valem para qualquer um; as raras, só para quem ganhou as conquistas dela
 * (conferido aqui, no servidor, a partir das conquistas da conta).
 */
export async function postSticker(
  db: DbStore,
  store: MessageStore,
  actor: Actor,
  channelId: string,
  rawSticker: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ message: ChatMessageView; recipients: string[] }>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  const sticker = parseSticker(rawSticker);
  if (!sticker) return fail("bad-sticker");
  const user = db.get().users.find((u) => u.id === actor.subjectId);
  if (!canUseSticker(sticker, user)) return fail("locked-sticker");
  return ok(await storeMessage(db, store, actor, channelId, access, { body: "", sticker: rawSticker as string, attachment: null }, now));
}

/** Diz por que uma figurinha rara está bloqueada (para a mensagem de erro). */
export function stickerLockedBy(db: DbStore, subjectId: string, rawSticker: unknown): string | null {
  const sticker = parseSticker(rawSticker);
  return sticker ? missingForSticker(sticker, db.get().users.find((u) => u.id === subjectId)) : null;
}

/** Grava uma mensagem com foto ou vídeo (o arquivo já foi guardado no armazenamento de mídia). A legenda é opcional. */
export async function postMedia(
  db: DbStore,
  store: MessageStore,
  actor: Actor,
  channelId: string,
  attachment: MessageAttachment,
  rawCaption: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ message: ChatMessageView; recipients: string[] }>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  let caption = "";
  if (typeof rawCaption === "string" && rawCaption.trim().length > 0) {
    const body = normalizeBody(rawCaption);
    if (!body.ok) return body;
    caption = body.value;
  }
  return ok(await storeMessage(db, store, actor, channelId, access, { body: caption, sticker: null, attachment }, now));
}

export interface HistoryPage {
  messages: ChatMessageView[];
  hasMore: boolean;
}

/** Lê mensagens de um canal. `before` carrega o histórico; `after` recupera o que passou durante uma queda de conexão. */
export async function readMessages(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  options: { before?: number; after?: number; limit?: number }
): Promise<ChatResult<HistoryPage>> {
  if (!accessFor(db, subjectId, channelId)) return fail("not-found");
  const limit = Math.min(CHAT_LIMITS.maxPageSize, Math.max(1, Math.floor(options.limit ?? CHAT_LIMITS.pageSize)));
  const page = await store.list(channelId, { before: options.before, after: options.after, limit });
  return ok({ messages: page.messages.map((m) => toMessageView(db, m)), hasMore: page.hasMore });
}

/** Apaga uma mensagem: quem escreveu, ou um Comandante/Oficial com nível maior que o de quem escreveu. */
export async function removeMessage(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  messageId: number
): Promise<ChatResult<{ recipients: string[]; attachment: MessageAttachment | null }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  const message = await store.get(channelId, messageId);
  if (!message) return fail("not-found");
  if (message.authorId !== subjectId && !access.canModerate(message.authorId)) return fail("forbidden");
  await store.remove(channelId, messageId);
  // Moderação (apagar a mensagem de outra pessoa) entra no registro do grupo; uma falha aqui não desfaz nem atrapalha a remoção.
  if (!access.peerId && message.authorId !== subjectId) await recordMessageRemoval(db, subjectId, channelId, message.authorId).catch(() => undefined);
  if (access.peerId) {
    const [latest] = (await store.list(channelId, { limit: 1 })).messages.slice(-1);
    await recordDmRemoval(
      db,
      channelId,
      { id: message.id, authorId: message.authorId, peerId: message.authorId === subjectId ? access.peerId : subjectId },
      latest ? { id: latest.id, authorId: latest.authorId, body: previewText({ body: latest.body, sticker: latest.sticker ?? null, attachment: latest.attachment ?? null }), createdAt: latest.createdAt } : null
    );
  }
  return ok({ recipients: access.recipients, attachment: message.attachment ?? null });
}

/** Lê um inteiro positivo de um parâmetro de URL (ou undefined se não veio ou é inválido). */
export function parseId(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d{1,15}$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}
