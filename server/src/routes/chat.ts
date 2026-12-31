import { listSaved, SAVED_LIMIT, saveMessage, unsaveMessage } from "../chat/saved.js";
import express, { Router, type NextFunction, type Request, type Response } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { findSession } from "../auth/sessions.js";
import { accessFor, CHAT_LIMITS, editMessage, MAX_PINS, parseId, pinMessage, postMedia, postMessage, postSticker, reactToMessage, readMessages, readPins, removeMessage, stickerLockedBy, typingTargets, type ChatError } from "../chat/chat.js";
import { createThread, listThreads, readThread, updateThread } from "../chat/threads.js";
import { closePoll, readPoll, voteInPoll } from "../chat/pollActions.js";
import { isBirthdaysCommand, isEventsListCommand, reminderArgs } from "../chat/commands.js";
import { birthdaysNotice, upcomingBirthdays } from "../profile/birthday.js";
import { answerEvent, cancelEvent, listUpcomingEvents, readEvent } from "../chat/eventActions.js";
import { sendEventNotices } from "../chat/eventSweeper.js";
import { cancelReminders, createReminder, listReminders, runReminderCommand } from "../chat/reminders.js";
import { DM_REQUEST_LIMIT } from "../friends/dm.js";
import { detectMedia, formatMb, maxBytesFor, parseDimension, type MessageAttachment } from "../chat/media.js";
import { getMediaStore } from "../chat/mediaStore.js";
import { env } from "../config/env.js";
import { formatEvent, getChatHub } from "../chat/hub.js";
import { announceNewMessage, announceReminder } from "../push/announce.js";
import { notifyFriendsOfPresence } from "../friends/notify.js";
import { getMessageStore } from "../chat/store.js";
import { applyGroupCallAccess } from "../services/groupAccess.js";
import { getDb } from "../storage/database.js";

export const chatRouter = Router();

// Muita mensagem de uma vez é spam (ou um bug): 8 a cada 10 segundos por pessoa.
const sendLimiter = createRateLimiter({ max: 8, windowMs: 10_000 });

const ERRORS: Record<ChatError, { status: number; message: string }> = {
  "not-found": { status: 404, message: "Conversa ou mensagem não encontrada." },
  forbidden: { status: 403, message: "Só quem escreveu a mensagem (ou o dono do grupo, nos canais) pode apagá-la." },
  empty: { status: 400, message: "Escreva alguma coisa antes de enviar." },
  "too-long": { status: 400, message: `A mensagem passa de ${CHAT_LIMITS.maxChars} caracteres.` },
  "bad-sticker": { status: 400, message: "Figurinha desconhecida." },
  "locked-sticker": { status: 403, message: "Esta figurinha ainda está bloqueada." },
  "bad-reply": { status: 400, message: "A mensagem que você quer responder não existe mais." },
  "bad-reaction": { status: 400, message: "Reação inválida: use um emoji." },
  "reaction-limit": { status: 409, message: "Esta mensagem já tem o máximo de emojis diferentes." },
  "request-limit": {
    status: 429,
    message: `Você já mandou ${DM_REQUEST_LIMIT} mensagens. Espere a pessoa aceitar a solicitação ou peça amizade a ela.`,
  },
  "request-text-only": { status: 403, message: "Até a pessoa aceitar a solicitação de mensagem, só dá para mandar texto." },
  "request-declined": { status: 403, message: "Essa pessoa não aceitou a sua solicitação de mensagem." },
  "not-editable": { status: 400, message: "Figurinhas não podem ser editadas." },
  "bad-command": { status: 400, message: "Comando inválido." },
  "poll-closed": { status: 409, message: "Esta enquete já foi encerrada." },
  "bad-option": { status: 400, message: "Essa opção não existe nesta enquete." },
  "event-closed": { status: 409, message: "Este evento já foi cancelado ou encerrado." },
  "no-permission": { status: 403, message: "Seu cargo nesta constelação não permite isso neste canal." },
  "pin-limit": { status: 409, message: `Este canal já tem ${MAX_PINS} mensagens fixadas. Desafixe alguma antes.` },
  "no-threads": { status: 400, message: "Tópicos só existem nos canais das constelações." },
  "bad-thread": { status: 404, message: "Esse tópico não existe mais." },
  "thread-archived": { status: 409, message: "Este tópico está arquivado. Peça a quem modera para reabri-lo." },
  "thread-exists": { status: 409, message: "Essa mensagem já tem um tópico." },
  "in-thread": { status: 400, message: "Mensagens de um tópico não podem ser fixadas." },
  timeout: { status: 403, message: "Você está em timeout nesta constelação." },
  slowmode: { status: 429, message: "Modo lento ativo neste canal. Espere um pouco para mandar outra mensagem." },
  automod: { status: 422, message: "O AutoMod barrou esta mensagem." },
  held: { status: 202, message: "Sua mensagem foi enviada para a revisão dos moderadores." },
};

/** Responde a uma falha de envio: o texto pronto que veio do servidor (modo lento, AutoMod...) e, no modo lento, o Retry-After. */
function sendFailure(res: Response, result: Extract<Awaited<ReturnType<typeof postMessage>>, { ok: false }>): void {
  if (result.timedOutGroupId) void applyGroupCallAccess(getDb(), result.timedOutGroupId); // o AutoMod deu timeout: sai das chamadas
  if (result.retryAfterMs !== undefined) res.set("Retry-After", String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
  if (result.error === "held") {
    res.status(202).json({ held: true, notice: result.message ?? ERRORS.held.message });
    return;
  }
  sendError(res, result.error, result.message);
}

function sendError(res: Response, error: ChatError, message?: string): void {
  const entry = ERRORS[error];
  res.status(entry.status).json({ error: message ?? entry.message });
}

const HEARTBEAT_MS = 20_000;

// GET /api/chat/stream  -> conexão aberta (SSE) com as mensagens novas de todos os canais dos seus grupos.
// Eventos: "ready" (conectou), "message" ({ message }), "removed" ({ channelId, id, threadId }), "reaction" ({ channelId, id, reactions, threadId }),
// "updated" ({ message }: editada, fixada, ou a origem de um tópico com resumo novo) e "typing".
chatRouter.get("/stream", (req, res) => {
  const auth = req.auth!;
  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // proxies (Render, nginx) não podem guardar a resposta antes de entregar
  });
  res.flushHeaders();
  res.write("retry: 3000\n");
  res.write(formatEvent("ready", { at: Date.now() }));

  const hub = getChatHub();
  const firstConnection = hub.count(auth.subjectId) === 0;
  const remove = hub.add({ subjectId: auth.subjectId, res });
  // Acabou de ficar online: os amigos veem na hora (em vez de esperar a próxima consulta).
  if (firstConnection) notifyFriendsOfPresence(auth.subjectId);

  // Um comentário de tempos em tempos mantém a conexão viva e, de quebra, confere se a sessão ainda vale.
  const heartbeat = setInterval(() => {
    if (!findSession(getDb(), auth.token)) {
      res.end();
      return;
    }
    res.write(": ping\n\n");
  }, HEARTBEAT_MS);
  heartbeat.unref();

  function cleanup(): void {
    clearInterval(heartbeat);
    remove();
    // Ficou sem nenhuma conexão: espera um instante (recarregar a página reconecta em segundos) antes de avisar os amigos.
    const timer = setTimeout(() => {
      if (hub.count(auth.subjectId) === 0) notifyFriendsOfPresence(auth.subjectId);
    }, 8000);
    timer.unref();
  }
  req.on("close", cleanup);
  res.on("close", cleanup);
});

// GET /api/chat/:channelId/messages?before=<id>&after=<id>&limit=50
chatRouter.get("/:channelId/messages", async (req, res, next) => {
  try {
    const result = await readMessages(getDb(), getMessageStore(), req.auth!.subjectId, req.params.channelId, {
      before: parseId(req.query.before),
      after: parseId(req.query.after),
      limit: parseId(typeof req.query.limit === "string" ? req.query.limit : undefined),
    });
    if (!result.ok) return sendError(res, result.error);
    res.json(result.value);
  } catch (err) {
    next(err);
  }
});

// POST /api/chat/:channelId/messages  { body, replyTo?, threadId? }  ou  { sticker: "s:oi", replyTo?, threadId? }
// (replyTo = id da mensagem respondida; threadId = id da mensagem de origem do tópico onde escrever, sem ele vai para o canal)
// Numa conversa direta com quem não é amigo (mas dividem uma constelação), a primeira mensagem cria uma solicitação de mensagem.
chatRouter.post("/:channelId/messages", async (req, res, next) => {
  try {
    const auth = req.auth!;
    if (!sendLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está mandando mensagens rápido demais." });
      return;
    }
    const sticker: unknown = req.body?.sticker;
    // "/lembrar ..." é pessoal: não vai para o canal, e a resposta é só de quem pediu (veja chat/reminders.ts).
    const reminder = sticker === undefined && typeof req.body?.body === "string" ? reminderArgs(req.body.body) : null;
    if (reminder !== null) {
      const outcome = await runReminderCommand(getDb(), auth.subjectId, req.params.channelId, reminder);
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.message });
        return;
      }
      res.json({ command: outcome });
      return;
    }
    // "/eventos" (a lista dos próximos eventos) também é pessoal.
    if (sticker === undefined && typeof req.body?.body === "string" && isEventsListCommand(req.body.body)) {
      if (!accessFor(getDb(), auth.subjectId, req.params.channelId)) return sendError(res, "not-found");
      const events = listUpcomingEvents(getDb(), auth.subjectId);
      res.json({ command: { ok: true, kind: "events", events, notice: events.length === 0 ? "Nenhum evento marcado. Crie um com /evento sexta 20h Noite de jogos." : `${events.length} evento${events.length === 1 ? "" : "s"} marcado${events.length === 1 ? "" : "s"}.` } });
      return;
    }
    // "/aniversarios" (os próximos aniversários das minhas constelações) também é pessoal.
    if (sticker === undefined && typeof req.body?.body === "string" && isBirthdaysCommand(req.body.body)) {
      if (!accessFor(getDb(), auth.subjectId, req.params.channelId)) return sendError(res, "not-found");
      res.json({ command: { ok: true, kind: "info", notice: birthdaysNotice(upcomingBirthdays(getDb(), auth.subjectId)) } });
      return;
    }
    const result =
      sticker !== undefined
        ? await postSticker(getDb(), getMessageStore(), auth, req.params.channelId, sticker, req.body?.replyTo, req.body?.threadId)
        : await postMessage(getDb(), getMessageStore(), auth, req.params.channelId, req.body?.body, req.body?.replyTo, req.body?.threadId);
    if (!result.ok) {
      if (result.error === "locked-sticker") {
        const missing = stickerLockedBy(getDb(), auth.subjectId, sticker);
        return sendError(res, result.error, missing ? `Figurinha rara: ganhe a conquista "${missing}" para usá-la.` : undefined);
      }
      return sendFailure(res, result);
    }

    const { message, recipients, parent } = result.value;
    announceNewMessage(message, recipients);
    if (parent) getChatHub().publish(recipients, "updated", { message: parent });
    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
});

// PUT | DELETE /api/chat/:channelId/messages/:id/reactions/:emoji  -> reage (ou tira a reação) com um emoji
const reactLimiter = createRateLimiter({ max: 20, windowMs: 10_000 });
function reactionHandler(on: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const id = parseId(req.params.id);
      if (id === undefined) return sendError(res, "not-found");
      if (!reactLimiter.consume(auth.subjectId)) {
        res.status(429).json({ error: "Calma! Você está reagindo rápido demais." });
        return;
      }
      const result = await reactToMessage(getDb(), getMessageStore(), auth.subjectId, req.params.channelId, id, req.params.emoji, on);
      if (!result.ok) return sendError(res, result.error);
      getChatHub().publish(result.value.recipients, "reaction", { channelId: req.params.channelId, id, reactions: result.value.reactions, threadId: result.value.threadId });
      res.json({ reactions: result.value.reactions });
    } catch (err) {
      next(err);
    }
  };
}
chatRouter.put("/:channelId/messages/:id/reactions/:emoji", reactionHandler(true));
chatRouter.delete("/:channelId/messages/:id/reactions/:emoji", reactionHandler(false));

// PATCH /api/chat/:channelId/messages/:id  { body }  -> edita o texto (só quem escreveu)
const editLimiter = createRateLimiter({ max: 12, windowMs: 10_000 });
chatRouter.patch("/:channelId/messages/:id", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    if (!editLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está editando rápido demais." });
      return;
    }
    const result = await editMessage(getDb(), getMessageStore(), auth.subjectId, req.params.channelId, id, req.body?.body);
    if (!result.ok) return sendError(res, result.error, result.message);
    if (result.value.changed) getChatHub().publish(result.value.recipients, "updated", { message: result.value.message });
    res.json({ message: result.value.message });
  } catch (err) {
    next(err);
  }
});

// ---- Mensagens salvas (lista pessoal, só contas) -------------------------------------------------------
// GET /api/chat/saved -> { items, limit } · PUT | DELETE /api/chat/:channelId/messages/:id/saved
const savedLimiter = createRateLimiter({ max: 60, windowMs: 60 * 1000 });
const SAVED_ERRORS: Record<string, { status: number; message: string }> = {
  "not-found": { status: 404, message: "Mensagem não encontrada." },
  limit: { status: 409, message: `Você já tem ${SAVED_LIMIT} mensagens salvas. Tire alguma para salvar outra.` },
  "account-only": { status: 403, message: "Mensagens salvas são só para contas." },
};
chatRouter.get("/saved", async (req, res, next) => {
  try {
    if (req.auth!.kind === "guest") {
      res.json({ items: [], limit: SAVED_LIMIT });
      return;
    }
    res.json({ items: await listSaved(getDb(), getMessageStore(), req.auth!.subjectId), limit: SAVED_LIMIT });
  } catch (err) {
    next(err);
  }
});
function savedHandler(on: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const id = parseId(req.params.id);
      if (id === undefined) return sendError(res, "not-found");
      if (!savedLimiter.consume(auth.subjectId)) {
        res.status(429).json({ error: "Calma! Você está mexendo rápido demais." });
        return;
      }
      const result = on ? await saveMessage(getDb(), getMessageStore(), auth.subjectId, req.params.channelId, id) : await unsaveMessage(getDb(), auth.subjectId, req.params.channelId, id);
      if (!result.ok) {
        const e = SAVED_ERRORS[result.error];
        res.status(e.status).json({ error: e.message });
        return;
      }
      res.json({ saved: on, count: result.value.count });
    } catch (err) {
      next(err);
    }
  };
}
chatRouter.put("/:channelId/messages/:id/saved", savedHandler(true));
chatRouter.delete("/:channelId/messages/:id/saved", savedHandler(false));

// PUT | DELETE /api/chat/:channelId/messages/:id/pin  -> fixa / desafixa (quem modera, ou os dois numa conversa direta)
function pinHandler(on: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = req.auth!;
      const id = parseId(req.params.id);
      if (id === undefined) return sendError(res, "not-found");
      if (!editLimiter.consume(auth.subjectId)) {
        res.status(429).json({ error: "Calma! Você está mexendo rápido demais." });
        return;
      }
      const result = await pinMessage(getDb(), getMessageStore(), auth.subjectId, req.params.channelId, id, on);
      if (!result.ok) return sendError(res, result.error, result.error === "forbidden" ? "Só quem modera o canal pode fixar mensagens." : undefined);
      getChatHub().publish(result.value.recipients, "updated", { message: result.value.message });
      res.json({ message: result.value.message });
    } catch (err) {
      next(err);
    }
  };
}
chatRouter.put("/:channelId/messages/:id/pin", pinHandler(true));
chatRouter.delete("/:channelId/messages/:id/pin", pinHandler(false));

// GET /api/chat/:channelId/pins  -> { messages }   (as fixadas, a mais recente primeiro)
chatRouter.get("/:channelId/pins", async (req, res, next) => {
  try {
    const result = await readPins(getDb(), getMessageStore(), req.auth!.subjectId, req.params.channelId);
    if (!result.ok) return sendError(res, result.error);
    res.json({ messages: result.value });
  } catch (err) {
    next(err);
  }
});

// ---- Eventos -----------------------------------------------------------------------------------------
// Criar é o POST /messages de sempre com "/evento ..." (a mensagem leva "📅 título"; o evento vem em `message.event`).
// As respostas (vou / talvez / não vou) não são secretas: o evento SSE "event" ({ channelId, messageId, event }) leva a lista de quem
// vai, e cada app descobre a própria resposta nela.

const eventLimiter = createRateLimiter({ max: 20, windowMs: 10_000 });
const EVENT_ERRORS: Partial<Record<ChatError, string>> = { forbidden: "Só quem criou o evento (ou quem modera o canal) pode cancelá-lo." };

function publishEvent(recipients: string[], channelId: string, messageId: number, event: unknown): void {
  getChatHub().publish(recipients, "event", { channelId, messageId, event });
}

// GET /api/chat/events  -> { events }   (os próximos eventos das minhas constelações)
chatRouter.get("/events", (req, res) => {
  res.json({ events: listUpcomingEvents(getDb(), req.auth!.subjectId) });
});

// GET /api/chat/:channelId/events/:id  -> { event }
chatRouter.get("/:channelId/events/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (id === undefined) return sendError(res, "not-found");
  const result = readEvent(getDb(), req.auth!.subjectId, req.params.channelId, id);
  if (!result.ok) return sendError(res, result.error);
  res.json({ event: result.value.event });
});

// PUT /api/chat/:channelId/events/:id/rsvp  { answer: "yes" | "maybe" | "no" | null }  -> { event }   (null tira a resposta)
chatRouter.put("/:channelId/events/:id/rsvp", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    if (!eventLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está respondendo rápido demais." });
      return;
    }
    const result = await answerEvent(getDb(), auth.subjectId, req.params.channelId, id, req.body?.answer === undefined ? null : req.body.answer);
    if (!result.ok) return sendError(res, result.error, result.message);
    publishEvent(result.value.recipients, req.params.channelId, id, result.value.event);
    res.json({ event: result.value.event });
  } catch (err) {
    next(err);
  }
});

// POST /api/chat/:channelId/events/:id/cancel  -> { event }   (quem criou, ou quem modera o canal)
chatRouter.post("/:channelId/events/:id/cancel", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    if (!eventLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Muitas ações seguidas." });
      return;
    }
    const result = await cancelEvent(getDb(), auth.subjectId, req.params.channelId, id);
    if (!result.ok) return sendError(res, result.error, result.message ?? EVENT_ERRORS[result.error]);
    if (result.value.changed) {
      publishEvent(result.value.recipients, req.params.channelId, id, result.value.event);
      // Quem tinha dito "vou" ou "talvez" fica sabendo do cancelamento (cartão ao vivo ou push).
      void sendEventNotices(getDb(), { deliver: announceReminder }, result.value.notify, req.params.channelId, `Cancelado: ${result.value.event.title}`, `evt:${req.params.channelId}:${id}:cancel`, Date.now()).catch(() => 0);
    }
    res.json({ event: result.value.event });
  } catch (err) {
    next(err);
  }
});

// ---- Enquetes ----------------------------------------------------------------------------------------
// Criar é o POST /messages de sempre com "/enquete ..." (a mensagem leva "📊 pergunta"; a enquete vem em `message.poll`).
// Os votos chegam a todos pelo evento SSE "poll" ({ channelId, messageId, poll }); o poll do evento nunca leva `mine` (cada pessoa
// guarda o seu), e numa enquete anônima ele também não diz quem votou.

const pollLimiter = createRateLimiter({ max: 20, windowMs: 10_000 });
const POLL_ERRORS: Partial<Record<ChatError, string>> = { forbidden: "Só quem criou a enquete (ou quem modera o canal) pode encerrá-la." };

function publishPoll(recipients: string[], channelId: string, messageId: number, poll: unknown): void {
  const { mine: _mine, ...shared } = poll as { mine?: string[] } & Record<string, unknown>;
  void _mine;
  getChatHub().publish(recipients, "poll", { channelId, messageId, poll: shared });
}

// GET /api/chat/:channelId/polls/:id  -> { poll, mine }
chatRouter.get("/:channelId/polls/:id", (req, res) => {
  const id = parseId(req.params.id);
  if (id === undefined) return sendError(res, "not-found");
  const result = readPoll(getDb(), req.auth!.subjectId, req.params.channelId, id);
  if (!result.ok) return sendError(res, result.error);
  res.json({ poll: result.value.poll, mine: result.value.mine });
});

// POST /api/chat/:channelId/polls/:id/vote  { option: "o1", on?: boolean }  -> { poll, mine }
// Sem `on`, alterna (clicar de novo na mesma opção tira o voto). Escolha única: votar em outra opção troca o voto.
chatRouter.post("/:channelId/polls/:id/vote", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    if (!pollLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está votando rápido demais." });
      return;
    }
    const on = typeof req.body?.on === "boolean" ? req.body.on : undefined;
    const result = await voteInPoll(getDb(), auth.subjectId, req.params.channelId, id, req.body?.option, on);
    if (!result.ok) return sendError(res, result.error, result.message);
    publishPoll(result.value.recipients, req.params.channelId, id, result.value.poll);
    res.json({ poll: result.value.poll, mine: result.value.mine });
  } catch (err) {
    next(err);
  }
});

// POST /api/chat/:channelId/polls/:id/close  -> { poll, mine }   (quem criou, ou quem modera o canal)
chatRouter.post("/:channelId/polls/:id/close", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    if (!pollLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está mexendo rápido demais." });
      return;
    }
    const result = await closePoll(getDb(), auth.subjectId, req.params.channelId, id);
    if (!result.ok) return sendError(res, result.error, result.message ?? POLL_ERRORS[result.error]);
    if (result.value.changed) publishPoll(result.value.recipients, req.params.channelId, id, result.value.poll);
    res.json({ poll: result.value.poll, mine: result.value.mine });
  } catch (err) {
    next(err);
  }
});

// ---- Lembretes ----------------------------------------------------------------------------------------
// Criar, listar e cancelar pelo texto é "/lembrar ..." no POST /messages (a resposta é `{ command: { kind, ... } }`). Estas rotas são
// para os botões do app (listar, cancelar, adiar). O aviso chega pelo evento SSE "reminder" ({ reminder }) ou por push.

const reminderLimiter = createRateLimiter({ max: 10, windowMs: 10_000 });

// GET /api/chat/reminders  -> { reminders }   (só os seus, do que vence primeiro)
chatRouter.get("/reminders", (req, res) => {
  res.json({ reminders: listReminders(getDb(), req.auth!.subjectId) });
});

// POST /api/chat/reminders  { channelId, text, afterMs }  -> 201 { reminder }   (afterMs: de 10 s a 1 ano)
chatRouter.post("/reminders", async (req, res, next) => {
  try {
    const auth = req.auth!;
    if (!reminderLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está mexendo rápido demais." });
      return;
    }
    const { channelId, text, afterMs } = (req.body ?? {}) as { channelId?: unknown; text?: unknown; afterMs?: unknown };
    if (typeof channelId !== "string" || !accessFor(getDb(), auth.subjectId, channelId)) return sendError(res, "not-found");
    if (typeof text !== "string" || typeof afterMs !== "number") {
      res.status(400).json({ error: "Informe channelId, text e afterMs." });
      return;
    }
    const now = Date.now();
    const created = await createReminder(getDb(), auth.subjectId, channelId, now + afterMs, text, now);
    if (!created.ok) {
      res.status(created.status).json({ error: created.message });
      return;
    }
    res.status(201).json({ reminder: created.reminder });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/chat/reminders/:id  -> { ok: true }   ("all" cancela todos os seus)
chatRouter.delete("/reminders/:id", async (req, res, next) => {
  try {
    const auth = req.auth!;
    if (!reminderLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está mexendo rápido demais." });
      return;
    }
    const id = req.params.id === "all" ? "all" : /^[a-f0-9]{4}$/.test(req.params.id) ? req.params.id : null;
    if (id === null) {
      res.status(400).json({ error: "Código inválido." });
      return;
    }
    const count = await cancelReminders(getDb(), auth.subjectId, id);
    if (count === 0) {
      res.status(404).json({ error: "Esse lembrete não existe mais." });
      return;
    }
    res.json({ ok: true, count });
  } catch (err) {
    next(err);
  }
});

// ---- Tópicos (threads) ----------------------------------------------------------------------------
// Escrever num tópico é o POST /messages de sempre com `threadId`. Os avisos em tempo real são o evento "updated" (a origem com o
// resumo novo: título, respostas, arquivado) e o "message" das respostas (com `threadId`).

const threadLimiter = createRateLimiter({ max: 12, windowMs: 10_000 });
const THREAD_FORBIDDEN = "Só quem abriu o tópico ou quem modera o canal pode fazer isso.";

// POST /api/chat/:channelId/messages/:id/thread  { title? }  -> { thread }   (abre um tópico a partir da mensagem)
chatRouter.post("/:channelId/messages/:id/thread", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    if (!threadLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está mexendo rápido demais." });
      return;
    }
    const result = await createThread(getDb(), getMessageStore(), auth.subjectId, req.params.channelId, id, req.body?.title);
    if (!result.ok) return sendError(res, result.error);
    getChatHub().publish(result.value.recipients, "updated", { message: result.value.thread.parent });
    res.status(201).json({ thread: result.value.thread });
  } catch (err) {
    next(err);
  }
});

// GET /api/chat/:channelId/threads?state=active|archived|all  -> { threads }   (o que teve resposta mais recentemente primeiro)
chatRouter.get("/:channelId/threads", async (req, res, next) => {
  try {
    const state = req.query.state === "active" || req.query.state === "archived" ? req.query.state : "all";
    const result = await listThreads(getDb(), getMessageStore(), req.auth!.subjectId, req.params.channelId, state);
    if (!result.ok) return sendError(res, result.error);
    res.json({ threads: result.value });
  } catch (err) {
    next(err);
  }
});

// GET /api/chat/:channelId/threads/:id/messages?before=<id>&after=<id>&limit=50  -> { thread, messages, hasMore }
chatRouter.get("/:channelId/threads/:id/messages", async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "bad-thread");
    const result = await readThread(getDb(), getMessageStore(), req.auth!.subjectId, req.params.channelId, id, {
      before: parseId(req.query.before),
      after: parseId(req.query.after),
      limit: parseId(typeof req.query.limit === "string" ? req.query.limit : undefined),
    });
    if (!result.ok) return sendError(res, result.error);
    res.json(result.value);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/chat/:channelId/threads/:id  { archived?: boolean, title?: string }  -> { thread }
// Arquivar, reabrir e renomear: quem abriu o tópico ou quem modera o canal.
chatRouter.patch("/:channelId/threads/:id", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "bad-thread");
    if (!threadLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está mexendo rápido demais." });
      return;
    }
    const result = await updateThread(getDb(), getMessageStore(), auth.subjectId, req.params.channelId, id, { archived: req.body?.archived, title: req.body?.title });
    if (!result.ok) return sendError(res, result.error, result.error === "forbidden" ? THREAD_FORBIDDEN : result.error === "empty" ? "Dê um nome ao tópico." : undefined);
    if (result.value.changed) getChatHub().publish(result.value.recipients, "updated", { message: result.value.thread.parent });
    res.json({ thread: result.value.thread });
  } catch (err) {
    next(err);
  }
});

// POST /api/chat/:channelId/typing  -> avisa os outros que você está escrevendo (nada é guardado; o app manda no máximo 1 a cada poucos segundos)
const typingLimiter = createRateLimiter({ max: 6, windowMs: 10_000 });
chatRouter.post("/:channelId/typing", (req, res) => {
  const auth = req.auth!;
  if (!typingLimiter.consume(`${auth.subjectId}:${req.params.channelId}`)) {
    res.status(204).end(); // excesso: ignora em silêncio (é só um aviso)
    return;
  }
  const target = typingTargets(getDb(), auth, req.params.channelId);
  if (!target) return sendError(res, "not-found");
  getChatHub().publish(target.recipients, "typing", { channelId: req.params.channelId, userId: auth.subjectId, name: target.name });
  res.status(204).end();
});

// DELETE /api/chat/:channelId/messages/:id  -> quem escreveu ou o dono do grupo
chatRouter.delete("/:channelId/messages/:id", async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    const result = await removeMessage(getDb(), getMessageStore(), req.auth!.subjectId, req.params.channelId, id);
    if (!result.ok) return sendError(res, result.error);
    // A foto ou o vídeo da mensagem apagada (e os das respostas, se era a origem de um tópico) também saem do armazenamento
    // (se falhar, a faxina da hora seguinte tira).
    for (const attachment of result.value.attachments) await getMediaStore().remove(attachment.key).catch(() => undefined);

    const hub = getChatHub();
    hub.publish(result.value.recipients, "removed", { channelId: req.params.channelId, id, threadId: result.value.threadId });
    if (result.value.parent) hub.publish(result.value.recipients, "updated", { message: result.value.parent });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Fotos e vídeos ------------------------------------------------------------------------------

// Enviar arquivo é pesado: 6 por minuto por pessoa.
const uploadLimiter = createRateLimiter({ max: 6, windowMs: 60_000 });

const { imageMaxBytes, videoMaxBytes, totalMaxBytes } = env.chatMedia;
const LIMITS_TEXT = `fotos até ${formatMb(imageMaxBytes)}, vídeos até ${formatMb(videoMaxBytes)}`;

/** Antes de ler o arquivo: a pessoa pode escrever neste canal e o tamanho declarado cabe no maior limite? */
function uploadGate(req: Request, res: Response, next: NextFunction): void {
  const auth = req.auth!;
  if (!accessFor(getDb(), auth.subjectId, req.params.channelId)) return sendError(res, "not-found");
  if (!uploadLimiter.consume(auth.subjectId)) {
    res.status(429).json({ error: "Calma! Você está enviando arquivos rápido demais. Tente de novo em instantes." });
    return;
  }
  const declared = Number(req.headers["content-length"]);
  if (Number.isFinite(declared) && declared > videoMaxBytes) {
    res.status(413).json({ error: `O arquivo tem ${formatMb(declared)} e passa do limite (${LIMITS_TEXT}).` });
    return;
  }
  next();
}

// POST /api/chat/:channelId/media?w=<largura>&h=<altura>   corpo = os bytes do arquivo (não JSON)
// Cabeçalhos opcionais: X-Caption (legenda, com encodeURIComponent), X-Reply-To (id da mensagem respondida) e X-Thread (id da origem do tópico). Responde { message } como o envio de texto.
chatRouter.post(
  "/:channelId/media",
  uploadGate,
  express.raw({ type: () => true, limit: videoMaxBytes }),
  async (req, res, next) => {
    let key: string | null = null;
    try {
      const auth = req.auth!;
      const data: unknown = req.body;
      if (!Buffer.isBuffer(data) || data.length === 0) {
        res.status(400).json({ error: "Nenhum arquivo recebido." });
        return;
      }
      const detected = detectMedia(data);
      if (!detected) {
        res.status(415).json({ error: "Formato não aceito. Envie fotos JPG, PNG, WebP ou GIF, ou vídeos MP4 ou WebM." });
        return;
      }
      const max = maxBytesFor(detected.kind, env.chatMedia);
      if (data.length > max) {
        const what = detected.kind === "video" ? "O vídeo" : "A foto";
        res.status(413).json({ error: `${what} tem ${formatMb(data.length)} e o limite é ${formatMb(max)}.` });
        return;
      }
      const media = getMediaStore();
      if ((await media.totalBytes()) + data.length > totalMaxBytes) {
        res.status(507).json({ error: "O espaço de fotos e vídeos do servidor está cheio. Avise quem cuida do servidor." });
        return;
      }

      let caption: string | undefined;
      const header = req.headers["x-caption"];
      if (typeof header === "string" && header.length <= 6000) {
        try {
          caption = decodeURIComponent(header);
        } catch {
          caption = undefined;
        }
      }

      key = await media.save(data, detected.mime);
      const attachment: MessageAttachment = { key, kind: detected.kind, mime: detected.mime, size: data.length };
      const width = parseDimension(req.query.w);
      const height = parseDimension(req.query.h);
      if (width && height) {
        attachment.width = width;
        attachment.height = height;
      }
      const replyHeader = req.headers["x-reply-to"];
      const replyTo = typeof replyHeader === "string" && /^\d{1,15}$/.test(replyHeader) ? Number(replyHeader) : undefined;
      const threadHeader = req.headers["x-thread"];
      const threadId = typeof threadHeader === "string" && /^\d{1,15}$/.test(threadHeader) ? Number(threadHeader) : undefined;
      const result = await postMedia(getDb(), getMessageStore(), auth, req.params.channelId, attachment, caption, replyTo, threadId);
      if (!result.ok) {
        await media.remove(key).catch(() => undefined);
        key = null;
        return sendFailure(res, result);
      }
      key = null;
      const { message, recipients, parent } = result.value;
      announceNewMessage(message, recipients);
      if (parent) getChatHub().publish(recipients, "updated", { message: parent });
      res.status(201).json({ message });
    } catch (err) {
      if (key) await getMediaStore().remove(key).catch(() => undefined);
      next(err);
    }
  }
);

// Arquivo grande demais para o corpo do pedido (o servidor corta a leitura no maior limite).
chatRouter.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err && typeof err === "object" && (err as { type?: string }).type === "entity.too.large") {
    res.status(413).json({ error: `O arquivo passa do limite (${LIMITS_TEXT}).` });
    return;
  }
  next(err);
});
