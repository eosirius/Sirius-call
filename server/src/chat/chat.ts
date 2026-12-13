import { isGuestId } from "../auth/sessions.js";
import { DM_REQUEST_LIMIT, dmAccess, recordDmMessage, recordDmRemoval, type DmMode } from "../friends/dm.js";
import { findChannelForMember, recordMessageRemoval } from "../groups/groups.js";
import { mentionsIn, mentionTagsIn, type MentionTag } from "./mentions.js";
import { groupOfChannel, nameInGroup } from "../groups/nicknames.js";
import { can, outranks, standingOf } from "../groups/roles.js";
import { getAvatar, getBadge, getBanner, getFrame } from "../profile/profile.js";
import type { MessageAttachment } from "./media.js";
import { parseReactionEmoji, replyOf, type MessageReply, type ReplyKind } from "./social.js";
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
  /** Reações com emoji: quem reagiu a cada um (o app conta e marca as dele). */
  reactions: { emoji: string; users: string[] }[];
  /** A mensagem que esta responde (null = não é uma resposta). */
  replyTo: ReplyView | null;
  /** Quando foi editada (null = nunca). */
  editedAt: number | null;
  /** Fixada: quando e por quem (null = não fixada). */
  pinnedAt: number | null;
  pinnedBy: string | null;
  /** As pessoas mencionadas com @nome (só em canais de constelação): o app destaca o nome e avisa quem foi citado. */
  mentions: { id: string; name: string }[];
  /** Menções coletivas que valeram (@todos ou @cargo): o app as destaca no texto (cargo com a cor dele). */
  mentionTags: MentionTag[];
  /** A constelação do canal (null nas conversas diretas): o app usa para aplicar o nível de aviso da constelação. */
  groupId: string | null;
  createdAt: number;
}

/** O resumo da mensagem respondida, com o nome atual de quem escreveu a original. */
export interface ReplyView {
  id: number;
  authorId: string;
  authorName: string;
  preview: string;
  kind: ReplyKind;
}

export type ChatError =
  | "not-found"
  | "forbidden"
  | "empty"
  | "too-long"
  | "bad-sticker"
  | "locked-sticker"
  /** A mensagem que se queria responder não existe neste canal. */
  | "bad-reply"
  | "bad-reaction"
  | "no-permission"
  | "reaction-limit"
  /** Solicitação de mensagem: já mandou o máximo de mensagens e a pessoa ainda não aceitou. */
  | "request-limit"
  /** Solicitação de mensagem: só texto até a pessoa aceitar. */
  | "request-text-only"
  /** A pessoa recusou a solicitação de mensagem. */
  | "request-declined"
  /** Só mensagens com texto (ou legenda) podem ser editadas; figurinhas não. */
  | "not-editable"
  /** O canal já tem o máximo de mensagens fixadas. */
  | "pin-limit";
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
function authorNameOf(db: DbStore, message: { authorId: string; authorName: string; channelId: string }): string {
  if (isGuestId(message.authorId)) return message.authorName;
  const account = db.get().users.find((u) => u.id === message.authorId)?.username ?? message.authorName;
  const group = groupOfChannel(db, message.channelId);
  return group ? nameInGroup(group, message.authorId, account) : account;
}

function replyView(db: DbStore, channelId: string, reply: MessageReply): ReplyView {
  return { ...reply, authorName: authorNameOf(db, { authorId: reply.authorId, authorName: reply.authorName, channelId }) };
}

export function toMessageView(db: DbStore, message: StoredMessage): ChatMessageView {
  const who = { kind: isGuestId(message.authorId) ? ("guest" as const) : ("user" as const), subjectId: message.authorId };
  return {
    ...message,
    attachment: message.attachment ?? null,
    sticker: message.sticker ?? null,
    reactions: (message.reactions ?? []).map((r) => ({ emoji: r.emoji, users: r.users })),
    editedAt: message.editedAt ?? null,
    pinnedAt: message.pinnedAt ?? null,
    pinnedBy: message.pinnedBy ?? null,
    mentions: mentionsIn(db, message.channelId, message.body, message.authorId),
    mentionTags: mentionTagsIn(db, message.channelId, message.body, message.authorId),
    groupId: groupOfChannel(db, message.channelId)?.id ?? null,
    replyTo: message.replyTo ? replyView(db, message.channelId, message.replyTo) : null,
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
  /** Esta pessoa pode fixar e desafixar mensagens aqui? (conversa direta: os dois; constelação: quem modera.) */
  canPin: boolean;
  /** Pode escrever, mandar foto/vídeo/figurinha e reagir aqui? (cargo; nas conversas diretas sempre sim.) */
  canSend: boolean;
  canAttach: boolean;
  canReact: boolean;
  /** Só nas conversas diretas: o outro lado. */
  peerId: string | null;
  /** Só nas conversas diretas: a relação (amigos, solicitação...). Veja friends/dm.ts. */
  dmMode: DmMode | null;
  /** Só em solicitação de mensagem pendente: quantas mensagens quem mandou já enviou. */
  requestSent: number;
}

/** O acesso de `subjectId` ao canal, ou null se o canal "não existe" para ele. */
export function accessFor(db: DbStore, subjectId: string, channelId: string): ChannelAccess | null {
  const dm = dmAccess(db, subjectId, channelId);
  if (dm) return { recipients: [subjectId, dm.peerId], canModerate: () => false, canSend: true, canAttach: true, canReact: true, canPin: dm.mode === "friends" || dm.mode === "accepted", peerId: dm.peerId, dmMode: dm.mode, requestSent: dm.sent };
  const found = findChannelForMember(db, subjectId, channelId);
  if (!found) return null;
  const { group } = found;
  const role = standingOf(group, subjectId);
  return {
    recipients: group.memberIds,
    canSend: can(role, "chat.send"),
    canAttach: can(role, "chat.attach"),
    canReact: can(role, "chat.react"),
    // Lê o grupo no momento da pergunta; quem já saiu do grupo tem nível 0 (qualquer moderador apaga as mensagens dele).
    canModerate: (authorId) => can(role, "messages.moderate") && outranks(role, standingOf(group, authorId)),
    // Fixar usa a mesma permissão de moderar mensagens (Comandante e Oficiais): não criamos permissão nova.
    canPin: can(role, "messages.moderate"),
    peerId: null,
    dmMode: null,
    requestSent: 0,
  };
}

/** O que uma mensagem leva: texto, uma figurinha ou uma mídia (a legenda da mídia vai em `body`). */
interface Content {
  body: string;
  sticker: string | null;
  attachment: MessageAttachment | null;
  replyTo: MessageReply | null;
}

/**
 * Conferências do que se pode mandar nesta conversa. Numa solicitação de mensagem (quem não é amigo): recusada = não escreve;
 * pendente = só texto e até DM_REQUEST_LIMIT mensagens; "new" já conta como solicitação a ser criada.
 */
function gateDm(access: ChannelAccess, content: { sticker: string | null; attachment: MessageAttachment | null }): ChatError | null {
  const mode = access.dmMode;
  if (mode === "declined") return "request-declined";
  if (mode === "new" || mode === "pending-sender") {
    if (content.sticker || content.attachment) return "request-text-only";
    if (mode === "pending-sender" && access.requestSent >= DM_REQUEST_LIMIT) return "request-limit";
  }
  return null;
}

/** Procura a mensagem respondida (precisa ser deste mesmo canal). `undefined` = não é uma resposta. */
async function resolveReply(store: MessageStore, channelId: string, replyToId: unknown): Promise<ChatResult<MessageReply | null>> {
  if (replyToId === undefined || replyToId === null) return ok(null);
  if (typeof replyToId !== "number" || !Number.isSafeInteger(replyToId) || replyToId <= 0) return fail("bad-reply");
  const target = await store.get(channelId, replyToId);
  return target ? ok(replyOf(target)) : fail("bad-reply");
}

/** O resumo curto da mensagem para a lista de conversas diretas (quem só mandou mídia ou figurinha não tem texto). */
function previewText(content: Pick<Content, "body" | "sticker" | "attachment">): string {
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
    { channelId, authorId: actor.subjectId, authorName: actor.displayName, body: content.body, attachment: content.attachment, sticker: content.sticker, replyTo: content.replyTo, createdAt: now },
    CHAT_LIMITS.keepPerChannel
  );
  // Conta a mensagem para as conquistas. Uma falha aqui não pode impedir o envio.
  await recordMessage(db, actor.subjectId, now).catch(() => undefined);
  // Conversa direta: guarda a prévia e conta como não lida para o outro lado.
  if (access.peerId) {
    await recordDmMessage(db, channelId, { id: stored.id, authorId: actor.subjectId, peerId: access.peerId, body: previewText(content), createdAt: stored.createdAt }, access.dmMode ?? "friends");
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
  replyToId?: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ message: ChatMessageView; recipients: string[] }>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  const body = normalizeBody(rawBody);
  if (!body.ok) return body;
  if (!access.canSend) return fail("no-permission");
  const blocked = gateDm(access, { sticker: null, attachment: null });
  if (blocked) return fail(blocked);
  const reply = await resolveReply(store, channelId, replyToId);
  if (!reply.ok) return reply;
  return ok(await storeMessage(db, store, actor, channelId, access, { body: body.value, sticker: null, attachment: null, replyTo: reply.value }, now));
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
  replyToId?: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ message: ChatMessageView; recipients: string[] }>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  if (!access.canSend) return fail("no-permission");
  const sticker = parseSticker(rawSticker);
  if (!sticker) return fail("bad-sticker");
  const user = db.get().users.find((u) => u.id === actor.subjectId);
  if (!canUseSticker(sticker, user)) return fail("locked-sticker");
  const blocked = gateDm(access, { sticker: rawSticker as string, attachment: null });
  if (blocked) return fail(blocked);
  const reply = await resolveReply(store, channelId, replyToId);
  if (!reply.ok) return reply;
  return ok(await storeMessage(db, store, actor, channelId, access, { body: "", sticker: rawSticker as string, attachment: null, replyTo: reply.value }, now));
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
  replyToId?: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ message: ChatMessageView; recipients: string[] }>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  if (!access.canSend || !access.canAttach) return fail("no-permission");
  const blocked = gateDm(access, { sticker: null, attachment });
  if (blocked) return fail(blocked);
  let caption = "";
  if (typeof rawCaption === "string" && rawCaption.trim().length > 0) {
    const body = normalizeBody(rawCaption);
    if (!body.ok) return body;
    caption = body.value;
  }
  const reply = await resolveReply(store, channelId, replyToId);
  if (!reply.ok) return reply;
  return ok(await storeMessage(db, store, actor, channelId, access, { body: caption, sticker: null, attachment, replyTo: reply.value }, now));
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

/**
 * Soma ou tira a reação de `subjectId` numa mensagem. Qualquer pessoa com acesso ao canal reage (mesmo a mensagens dos outros);
 * numa solicitação de mensagem recusada, não. Devolve as reações novas da mensagem.
 */
export async function reactToMessage(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  messageId: number,
  rawEmoji: unknown,
  on: boolean
): Promise<ChatResult<{ recipients: string[]; reactions: ChatMessageView["reactions"] }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (access.dmMode === "declined") return fail("request-declined");
  if (!access.canReact) return fail("no-permission");
  const emoji = parseReactionEmoji(rawEmoji);
  if (!emoji) return fail("bad-reaction");
  const result = await store.react(channelId, messageId, emoji, subjectId, on);
  if (!result.ok) return fail(result.reason === "limit" ? "reaction-limit" : "not-found");
  return ok({ recipients: access.recipients, reactions: toMessageView(db, result.message).reactions });
}

/** Quantas mensagens um canal pode ter fixadas ao mesmo tempo. */
export const MAX_PINS = 20;

/**
 * Edita o texto de uma mensagem. Só quem escreveu (nem moderador edita a fala dos outros), só mensagens com texto ou
 * legenda de foto/vídeo. A mensagem ganha a marca "editado". Texto igual ao atual não muda nada.
 */
export async function editMessage(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  messageId: number,
  rawBody: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ recipients: string[]; message: ChatMessageView; changed: boolean }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (access.dmMode === "declined") return fail("request-declined");
  if (!access.canSend) return fail("no-permission");
  const message = await store.get(channelId, messageId);
  if (!message) return fail("not-found");
  if (message.authorId !== subjectId) return fail("forbidden");
  if (message.sticker) return fail("not-editable");

  // Mídia pode ficar sem legenda; texto não.
  const hasMedia = !!message.attachment;
  let body: string;
  if (hasMedia && typeof rawBody === "string" && rawBody.trim() === "") body = "";
  else {
    const normalized = normalizeBody(rawBody);
    if (!normalized.ok) return normalized;
    body = normalized.value;
  }
  if (body === message.body) return ok({ recipients: access.recipients, message: toMessageView(db, message), changed: false });
  const saved = await store.patch(channelId, messageId, { body, editedAt: now });
  if (!saved) return fail("not-found");
  return ok({ recipients: access.recipients, message: toMessageView(db, saved), changed: true });
}

/** Fixa (`on`) ou desafixa uma mensagem. Em constelação, quem modera; em conversa direta, qualquer um dos dois. */
export async function pinMessage(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  messageId: number,
  on: boolean,
  now: number = Date.now()
): Promise<ChatResult<{ recipients: string[]; message: ChatMessageView }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (!access.canPin) return fail("forbidden");
  const message = await store.get(channelId, messageId);
  if (!message) return fail("not-found");
  if (!!message.pinnedAt === on) return ok({ recipients: access.recipients, message: toMessageView(db, message) });
  if (on && (await store.pinned(channelId)).length >= MAX_PINS) return fail("pin-limit");
  const saved = await store.patch(channelId, messageId, on ? { pinnedAt: now, pinnedBy: subjectId } : { pinnedAt: null, pinnedBy: null });
  if (!saved) return fail("not-found");
  return ok({ recipients: access.recipients, message: toMessageView(db, saved) });
}

/** As mensagens fixadas do canal (a mais recente primeiro). */
export async function readPins(db: DbStore, store: MessageStore, subjectId: string, channelId: string): Promise<ChatResult<ChatMessageView[]>> {
  if (!accessFor(db, subjectId, channelId)) return fail("not-found");
  return ok((await store.pinned(channelId)).map((m) => toMessageView(db, m)));
}

/**
 * "Fulano está escrevendo...": quem recebe o aviso e o nome a mostrar. Nada é guardado. Só conversas em que o outro lado já
 * aceitou (amigos) ou canais de constelação; solicitações de mensagem não mostram nem avisam isso.
 */
export function typingTargets(db: DbStore, actor: Actor, channelId: string): { recipients: string[]; name: string } | null {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return null;
  if (access.dmMode !== null && access.dmMode !== "friends" && access.dmMode !== "accepted") return null;
  return {
    recipients: access.recipients.filter((id) => id !== actor.subjectId),
    name: authorNameOf(db, { authorId: actor.subjectId, authorName: actor.displayName, channelId }),
  };
}

/** Lê um inteiro positivo de um parâmetro de URL (ou undefined se não veio ou é inválido). */
export function parseId(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d{1,15}$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}
