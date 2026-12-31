import { isGuestId } from "../auth/sessions.js";
import { DM_REQUEST_LIMIT, dmAccess, recordDmMessage, recordDmRemoval, type DmMode } from "../friends/dm.js";
import { viewerIds } from "../groups/channelAccess.js";
import { findChannelForMember, recordMessageRemoval } from "../groups/groups.js";
import { mentionsIn, mentionTagsIn, type MentionTag } from "./mentions.js";
import { groupOfChannel, nameInGroup } from "../groups/nicknames.js";
import { can, outranks, standingOf } from "../groups/roles.js";
import { enforceAutomod, evaluateAutomod } from "../groups/automod.js";
import { activeTimeout, formatDuration, noteSent, slowmodeWait } from "../groups/moderation.js";
import { getAvatar, getBadge, getBanner, getFrame } from "../profile/profile.js";
import type { MessageAttachment } from "./media.js";
import { parseReactionEmoji, replyOf, type MessageReply, type ReplyKind } from "./social.js";
import { applySlashCommand } from "./commands.js";
import { pickBody, pickCandidates, pickOne } from "./pick.js";
import { createEvent, eventBody, eventView, getEvent, removeEvent, type EventView, type NewEvent } from "./events.js";
import { createPoll, getPoll, pollBody, pollView, removePoll, type NewPoll, type PollView } from "./polls.js";
import { canUseSticker, missingForSticker, parseSticker } from "./stickers.js";
import type { DbStore } from "../storage/database.js";
import { recordMessage } from "../profile/activity.js";
import type { MessageStore, StoredMessage } from "./store.js";
import { summarizeThread, type ThreadSummary } from "./threadState.js";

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
  /** Resposta dentro de um tópico: o id da mensagem de origem (null = mensagem normal do canal). */
  threadId: number | null;
  /** Só na mensagem de origem de um tópico: o resumo do tópico (null = sem tópico). */
  thread: ThreadSummary | null;
  /** Enquete (null = a mensagem não é uma enquete). Os votos vivem em chat/polls.ts. */
  poll: PollView | null;
  /** Evento marcado (null = a mensagem não é um evento). As respostas vivem em chat/events.ts. */
  event: EventView | null;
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
  /** Comando de barra conhecido usado do jeito errado (o texto da explicação vai junto). */
  | "bad-command"
  /** Enquete: já encerrada (não aceita voto). */
  | "poll-closed"
  /** Enquete: a opção não existe. */
  | "bad-option"
  /** Evento: já cancelado ou encerrado (não aceita resposta). */
  | "event-closed"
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
  | "pin-limit"
  /** Tópicos só existem nos canais das constelações (não nas conversas diretas). */
  | "no-threads"
  /** O tópico não existe (ou a mensagem não pode ser origem de um). */
  | "bad-thread"
  /** O tópico está arquivado: só leitura até alguém reabrir. */
  | "thread-archived"
  /** Essa mensagem já tem um tópico. */
  | "thread-exists"
  /** Mensagens dentro de um tópico não podem ser fixadas. */
  | "in-thread"
  /** A pessoa está em timeout nesta constelação. */
  | "timeout"
  /** Modo lento: ainda não passou o intervalo desde a última mensagem. */
  | "slowmode"
  /** O AutoMod barrou a mensagem. */
  | "automod"
  /** O AutoMod reteve a mensagem (conta nova) para um moderador revisar. */
  | "held";

/** Detalhes que algumas falhas levam para a rota responder melhor. */
export interface ChatFailExtra {
  /** Texto pronto para a pessoa (substitui o padrão do erro). */
  message?: string;
  /** Modo lento: quanto falta (ms). */
  retryAfterMs?: number;
  /** O AutoMod deu timeout: a rota precisa tirar a pessoa das chamadas do grupo. */
  timedOutGroupId?: string;
}
export type ChatResult<T> = { ok: true; value: T } | ({ ok: false; error: ChatError } & ChatFailExtra);

const fail = (error: ChatError, extra: ChatFailExtra = {}): { ok: false; error: ChatError } & ChatFailExtra => ({ ok: false, error, ...extra });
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
export function authorNameOf(db: DbStore, message: { authorId: string; authorName: string; channelId: string }): string {
  if (isGuestId(message.authorId)) return message.authorName;
  const account = db.get().users.find((u) => u.id === message.authorId)?.username ?? message.authorName;
  const group = groupOfChannel(db, message.channelId);
  return group ? nameInGroup(group, message.authorId, account) : account;
}

function replyView(db: DbStore, channelId: string, reply: MessageReply): ReplyView {
  return { ...reply, authorName: authorNameOf(db, { authorId: reply.authorId, authorName: reply.authorName, channelId }) };
}

/** `viewerId` (quando se sabe quem vai ler) põe na enquete as escolhas dessa pessoa: é assim que o voto anônimo volta para quem votou. */
export function toMessageView(db: DbStore, message: StoredMessage, viewerId?: string): ChatMessageView {
  // `thread` cru (com quem abriu etc.) não vai para o app: só o resumo.
  const { thread: _thread, ...rest } = message;
  void _thread;
  const who = { kind: isGuestId(message.authorId) ? ("guest" as const) : ("user" as const), subjectId: message.authorId };
  const poll = getPoll(db, message.channelId, message.id);
  const event = getEvent(db, message.channelId, message.id);
  return {
    ...rest,
    poll: poll ? pollView(db, poll, viewerId) : null,
    event: event ? eventView(db, event) : null,
    attachment: message.attachment ?? null,
    sticker: message.sticker ?? null,
    reactions: (message.reactions ?? []).map((r) => ({ emoji: r.emoji, users: r.users })),
    editedAt: message.editedAt ?? null,
    pinnedAt: message.pinnedAt ?? null,
    pinnedBy: message.pinnedBy ?? null,
    mentions: mentionsIn(db, message.channelId, message.body, message.authorId),
    mentionTags: mentionTagsIn(db, message.channelId, message.body, message.authorId),
    threadId: message.threadId ?? null,
    thread: message.thread ? summarizeThread(message.thread) : null,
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
  /** Constelação do canal (null nas conversas diretas) e o nome do canal. */
  groupId: string | null;
  channelName: string;
  /** Modo lento do canal (ms; 0 = desligado). */
  slowmodeMs: number;
  /** Até quando a pessoa está em timeout nesta constelação (null = não está). */
  timeoutUntil: number | null;
  /** Quem modera mensagens não passa por modo lento nem por AutoMod. */
  exempt: boolean;
}

/** O acesso de `subjectId` ao canal, ou null se o canal "não existe" para ele. */
export function accessFor(db: DbStore, subjectId: string, channelId: string): ChannelAccess | null {
  const dm = dmAccess(db, subjectId, channelId);
  if (dm) return { recipients: [subjectId, dm.peerId], canModerate: () => false, canSend: true, canAttach: true, canReact: true, canPin: dm.mode === "friends" || dm.mode === "accepted", peerId: dm.peerId, dmMode: dm.mode, requestSent: dm.sent, groupId: null, channelName: "", slowmodeMs: 0, timeoutUntil: null, exempt: true };
  const found = findChannelForMember(db, subjectId, channelId);
  if (!found) return null;
  const { group } = found;
  const role = standingOf(group, subjectId);
  return {
    recipients: viewerIds(group, found.channel),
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
    groupId: group.id,
    channelName: found.channel.name,
    slowmodeMs: found.channel.slowmodeMs ?? 0,
    timeoutUntil: activeTimeout(group, subjectId, Date.now())?.until ?? null,
    exempt: can(role, "messages.moderate"),
  };
}

/** O que uma mensagem leva: texto, uma figurinha ou uma mídia (a legenda da mídia vai em `body`). */
interface Content {
  body: string;
  sticker: string | null;
  attachment: MessageAttachment | null;
  replyTo: MessageReply | null;
  /** Escrita dentro de um tópico: o id da mensagem de origem (já conferido por `resolveThread`). */
  threadId: number | null;
}

/** O que uma escrita devolve: a mensagem nova, quem recebe e, se foi num tópico, a origem já com a contagem nova. */
export interface Posted {
  message: ChatMessageView;
  recipients: string[];
  parent: ChatMessageView | null;
}

/**
 * Confere o tópico onde se quer escrever. `undefined`/`null` = mensagem normal do canal. Tópico inexistente, arquivado (à mão ou
 * por tempo) ou numa conversa direta recusa.
 */
async function resolveThread(store: MessageStore, access: ChannelAccess, channelId: string, rawThreadId: unknown, now: number): Promise<ChatResult<number | null>> {
  if (rawThreadId === undefined || rawThreadId === null) return ok(null);
  if (access.peerId) return fail("no-threads");
  if (typeof rawThreadId !== "number" || !Number.isSafeInteger(rawThreadId) || rawThreadId <= 0) return fail("bad-thread");
  const parent = await store.get(channelId, rawThreadId);
  if (!parent || !parent.thread || parent.threadId) return fail("bad-thread");
  if (summarizeThread(parent.thread, now).archived) return fail("thread-archived");
  return ok(parent.id);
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
async function resolveReply(store: MessageStore, channelId: string, replyToId: unknown, threadId: number | null): Promise<ChatResult<MessageReply | null>> {
  if (replyToId === undefined || replyToId === null) return ok(null);
  if (typeof replyToId !== "number" || !Number.isSafeInteger(replyToId) || replyToId <= 0) return fail("bad-reply");
  const target = await store.get(channelId, replyToId);
  if (!target) return fail("bad-reply");
  // Dentro de um tópico só se responde a mensagens dele (ou à origem); fora, não se responde a mensagens de tópico.
  if (threadId !== null ? target.id !== threadId && target.threadId !== threadId : !!target.threadId) return fail("bad-reply");
  return ok(replyOf(target));
}

/** O resumo curto da mensagem para a lista de conversas diretas (quem só mandou mídia ou figurinha não tem texto). */
function previewText(content: Pick<Content, "body" | "sticker" | "attachment">): string {
  if (content.body) return content.body;
  if (content.sticker) return "Figurinha";
  return content.attachment?.kind === "video" ? "Vídeo" : "Foto";
}

/**
 * O que só vale nos canais de constelação, na hora de enviar: timeout, modo lento e AutoMod.
 * Roda por último (depois das conferências de cargo, figurinha, resposta e tópico) e só anota o envio se a mensagem passou.
 */
async function groupSendGate(
  db: DbStore,
  actor: Actor,
  channelId: string,
  access: ChannelAccess,
  content: { text: string; kind: "text" | "sticker" | "media" },
  now: number
): Promise<ChatResult<true>> {
  const groupId = access.groupId;
  if (!groupId) return ok(true as const);
  const until = access.timeoutUntil ?? 0;
  if (until > now) return fail("timeout", { message: `Você está em timeout: faltam ${formatDuration(until - now)} para poder escrever de novo.` });
  if (access.exempt) return ok(true as const);

  const wait = slowmodeWait(channelId, actor.subjectId, access.slowmodeMs, now);
  if (wait > 0) return fail("slowmode", { retryAfterMs: wait, message: `Modo lento: espere ${formatDuration(wait)} para mandar outra mensagem neste canal.` });

  const group = db.get().groups.find((g) => g.id === groupId);
  if (group?.automod && group.automod.rules.length > 0) {
    const user = db.get().users.find((u) => u.id === actor.subjectId);
    const session = user ? undefined : db.get().sessions.find((s) => s.subjectId === actor.subjectId);
    const since = user?.createdAt ?? session?.createdAt;
    const hits = evaluateAutomod({ group, subjectId: actor.subjectId, text: content.text, kind: content.kind, accountAgeMs: since === undefined ? null : now - since, now });
    const outcome = await enforceAutomod(db, hits, { groupId, subjectId: actor.subjectId, authorName: actor.displayName, channelId, channelName: access.channelName, text: content.text, now });
    if (outcome.kind === "blocked") return fail("automod", { message: outcome.message, ...(outcome.timedOut ? { timedOutGroupId: groupId } : {}) });
    if (outcome.kind === "held") return fail("held", { message: outcome.message });
  }
  noteSent(channelId, actor.subjectId, access.slowmodeMs, now);
  return ok(true as const);
}

/** Libera uma mensagem retida (aprovada por um moderador): grava como se a pessoa a tivesse mandado agora. */
export async function postHeldMessage(
  db: DbStore,
  store: MessageStore,
  held: { authorId: string; authorName: string; channelId: string; body: string },
  now: number = Date.now()
): Promise<ChatResult<Posted>> {
  const access = accessFor(db, held.authorId, held.channelId);
  if (!access) return fail("not-found"); // a pessoa saiu do grupo ou o canal acabou
  return ok(await storeMessage(db, store, { subjectId: held.authorId, displayName: held.authorName }, held.channelId, access, { body: held.body, sticker: null, attachment: null, replyTo: null, threadId: null }, now));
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
): Promise<Posted> {
  const stored = await store.add(
    { channelId, authorId: actor.subjectId, authorName: actor.displayName, body: content.body, attachment: content.attachment, sticker: content.sticker, replyTo: content.replyTo, threadId: content.threadId, createdAt: now },
    CHAT_LIMITS.keepPerChannel
  );
  // Resposta de tópico: soma na contagem da origem e renova as 24 h antes do arquivamento.
  const parent = content.threadId !== null ? await store.touchThread(channelId, content.threadId, 1, now).catch(() => null) : null;
  // Conta a mensagem para as conquistas. Uma falha aqui não pode impedir o envio.
  await recordMessage(db, actor.subjectId, now).catch(() => undefined);
  // Conversa direta: guarda a prévia e conta como não lida para o outro lado.
  if (access.peerId) {
    await recordDmMessage(db, channelId, { id: stored.id, authorId: actor.subjectId, peerId: access.peerId, body: previewText(content), createdAt: stored.createdAt }, access.dmMode ?? "friends");
  }
  return { message: toMessageView(db, stored), recipients: access.recipients, parent: parent ? toMessageView(db, parent) : null };
}

/** Escreve uma mensagem de texto num canal. Só membros do grupo escrevem; para quem não é, o canal "não existe". */
export async function postMessage(
  db: DbStore,
  store: MessageStore,
  actor: Actor,
  channelId: string,
  rawBody: unknown,
  replyToId?: unknown,
  threadId?: unknown,
  now: number = Date.now()
): Promise<ChatResult<Posted>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  const typed = normalizeBody(rawBody);
  if (!typed.ok) return typed;
  if (!access.canSend) return fail("no-permission");
  // Comandos de barra (/roll, /flip...): o servidor decide o resultado e o texto final segue por todas as barreiras abaixo.
  const command = applySlashCommand(typed.value, undefined, now);
  if (command.kind === "error") return fail("bad-command", { message: command.message });
  // Enquete: a mensagem leva "📊 pergunta"; só em canais de constelação (a conversa direta não tem votação).
  if (command.kind === "poll" && access.peerId) return fail("bad-command", { message: "Enquetes só existem nos canais das constelações." });
  if (command.kind === "event" && access.peerId) return fail("bad-command", { message: "Eventos só existem nos canais das constelações." });
  // "/quem": sorteia entre quem enxerga o canal (a conversa direta: os dois).
  const picked = command.kind === "pick" ? pickOne(pickCandidates(db, access.groupId, access.recipients)) : null;
  if (command.kind === "pick" && picked === null) return fail("bad-command", { message: "Não há ninguém para sortear aqui." });
  const body =
    command.kind === "replace"
      ? normalizeBody(command.body)
      : command.kind === "pick" && picked !== null
        ? normalizeBody(pickBody(command.question, picked.name))
      : command.kind === "poll"
        ? normalizeBody(pollBody(command.poll.question))
        : command.kind === "event"
          ? normalizeBody(eventBody(command.event.title))
          : typed;
  if (!body.ok) return body;
  const blocked = gateDm(access, { sticker: null, attachment: null });
  if (blocked) return fail(blocked);
  const thread = await resolveThread(store, access, channelId, threadId, now);
  if (!thread.ok) return thread;
  const reply = await resolveReply(store, channelId, replyToId, thread.value);
  if (!reply.ok) return reply;
  // O AutoMod lê também as opções da enquete (senão uma palavra barrada passaria escondida numa opção).
  const gateText =
    command.kind === "poll" ? `${command.poll.question}\n${command.poll.options.join("\n")}` : command.kind === "event" ? `${command.event.title}\n${command.event.description}` : body.value;
  const gate = await groupSendGate(db, actor, channelId, access, { text: gateText, kind: "text" }, now);
  if (!gate.ok) return gate;
  const posted = await storeMessage(db, store, actor, channelId, access, { body: body.value, sticker: null, attachment: null, replyTo: reply.value, threadId: thread.value }, now);
  if (command.kind === "poll") return ok(await withPoll(db, posted, actor.subjectId, command.poll, now));
  if (command.kind === "event") return ok(await withEvent(db, posted, actor.subjectId, command.event, now));
  return ok(posted);
}

/** Cria o evento da mensagem que acabou de ser gravada e devolve a mensagem já com ele. */
async function withEvent(db: DbStore, posted: Posted, authorId: string, event: NewEvent, now: number): Promise<Posted> {
  const record = await createEvent(db, { ...event, channelId: posted.message.channelId, messageId: posted.message.id, createdBy: authorId }, now);
  return { ...posted, message: { ...posted.message, event: eventView(db, record, now) } };
}

/** Cria a enquete da mensagem que acabou de ser gravada e devolve a mensagem já com ela. */
async function withPoll(db: DbStore, posted: Posted, authorId: string, poll: NewPoll, now: number): Promise<Posted> {
  const record = await createPoll(db, { ...poll, channelId: posted.message.channelId, messageId: posted.message.id, createdBy: authorId }, now);
  return { ...posted, message: { ...posted.message, poll: pollView(db, record) } };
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
  threadId?: unknown,
  now: number = Date.now()
): Promise<ChatResult<Posted>> {
  const access = accessFor(db, actor.subjectId, channelId);
  if (!access) return fail("not-found");
  if (!access.canSend) return fail("no-permission");
  const sticker = parseSticker(rawSticker);
  if (!sticker) return fail("bad-sticker");
  const user = db.get().users.find((u) => u.id === actor.subjectId);
  if (!canUseSticker(sticker, user)) return fail("locked-sticker");
  const blocked = gateDm(access, { sticker: rawSticker as string, attachment: null });
  if (blocked) return fail(blocked);
  const thread = await resolveThread(store, access, channelId, threadId, now);
  if (!thread.ok) return thread;
  const reply = await resolveReply(store, channelId, replyToId, thread.value);
  if (!reply.ok) return reply;
  const gate = await groupSendGate(db, actor, channelId, access, { text: "", kind: "sticker" }, now);
  if (!gate.ok) return gate;
  return ok(await storeMessage(db, store, actor, channelId, access, { body: "", sticker: rawSticker as string, attachment: null, replyTo: reply.value, threadId: thread.value }, now));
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
  threadId?: unknown,
  now: number = Date.now()
): Promise<ChatResult<Posted>> {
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
  const thread = await resolveThread(store, access, channelId, threadId, now);
  if (!thread.ok) return thread;
  const reply = await resolveReply(store, channelId, replyToId, thread.value);
  if (!reply.ok) return reply;
  const gate = await groupSendGate(db, actor, channelId, access, { text: caption, kind: "media" }, now);
  if (!gate.ok) return gate;
  return ok(await storeMessage(db, store, actor, channelId, access, { body: caption, sticker: null, attachment, replyTo: reply.value, threadId: thread.value }, now));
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
  return ok({ messages: page.messages.map((m) => toMessageView(db, m, subjectId)), hasMore: page.hasMore });
}

/** Apaga uma mensagem: quem escreveu, ou um Comandante/Oficial com nível maior que o de quem escreveu. */
export async function removeMessage(
  db: DbStore,
  store: MessageStore,
  subjectId: string,
  channelId: string,
  messageId: number
): Promise<ChatResult<{ recipients: string[]; attachments: MessageAttachment[]; threadId: number | null; parent: ChatMessageView | null }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  const message = await store.get(channelId, messageId);
  if (!message) return fail("not-found");
  if (message.authorId !== subjectId && !access.canModerate(message.authorId)) return fail("forbidden");
  await store.remove(channelId, messageId);
  await removePoll(db, channelId, messageId).catch(() => undefined);
  await removeEvent(db, channelId, messageId).catch(() => undefined);
  const attachments: MessageAttachment[] = message.attachment ? [message.attachment] : [];
  // Apagar a origem de um tópico apaga o tópico todo (as respostas e as mídias delas).
  if (message.thread) for (const reply of await store.removeThread(channelId, message.id)) if (reply.attachment) attachments.push(reply.attachment);
  // Apagar uma resposta tira uma da contagem da origem.
  const parent = message.threadId ? await store.touchThread(channelId, message.threadId, -1, null).catch(() => null) : null;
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
  return ok({ recipients: access.recipients, attachments, threadId: message.threadId ?? null, parent: parent ? toMessageView(db, parent) : null });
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
): Promise<ChatResult<{ recipients: string[]; reactions: ChatMessageView["reactions"]; threadId: number | null }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (access.dmMode === "declined") return fail("request-declined");
  if (!access.canReact) return fail("no-permission");
  if (access.timeoutUntil !== null && access.timeoutUntil > Date.now()) return fail("timeout", { message: `Você está em timeout: faltam ${formatDuration(access.timeoutUntil - Date.now())} para poder reagir.` });
  const emoji = parseReactionEmoji(rawEmoji);
  if (!emoji) return fail("bad-reaction");
  const result = await store.react(channelId, messageId, emoji, subjectId, on);
  if (!result.ok) return fail(result.reason === "limit" ? "reaction-limit" : "not-found");
  return ok({ recipients: access.recipients, reactions: toMessageView(db, result.message).reactions, threadId: result.message.threadId ?? null });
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
  if (getPoll(db, channelId, messageId)) return fail("not-editable", { message: "Enquetes não podem ser editadas. Apague e crie outra." });
  if (getEvent(db, channelId, messageId)) return fail("not-editable", { message: "Eventos não podem ser editados. Cancele e crie outro." });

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
  if (message.threadId) return fail("in-thread");
  if (!!message.pinnedAt === on) return ok({ recipients: access.recipients, message: toMessageView(db, message) });
  if (on && (await store.pinned(channelId)).length >= MAX_PINS) return fail("pin-limit");
  const saved = await store.patch(channelId, messageId, on ? { pinnedAt: now, pinnedBy: subjectId } : { pinnedAt: null, pinnedBy: null });
  if (!saved) return fail("not-found");
  return ok({ recipients: access.recipients, message: toMessageView(db, saved) });
}

/** As mensagens fixadas do canal (a mais recente primeiro). */
export async function readPins(db: DbStore, store: MessageStore, subjectId: string, channelId: string): Promise<ChatResult<ChatMessageView[]>> {
  if (!accessFor(db, subjectId, channelId)) return fail("not-found");
  return ok((await store.pinned(channelId)).map((m) => toMessageView(db, m, subjectId)));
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
