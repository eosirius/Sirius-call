import { Router, type Response } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { findSession } from "../auth/sessions.js";
import { CHAT_LIMITS, parseId, postMessage, readMessages, removeMessage, type ChatError } from "../chat/chat.js";
import { formatEvent, getChatHub } from "../chat/hub.js";
import { notifyFriendsOfPresence } from "../friends/notify.js";
import { getMessageStore } from "../chat/store.js";
import { getDb } from "../storage/database.js";

export const chatRouter = Router();

// Muita mensagem de uma vez é spam (ou um bug): 8 a cada 10 segundos por pessoa.
const sendLimiter = createRateLimiter({ max: 8, windowMs: 10_000 });

const ERRORS: Record<ChatError, { status: number; message: string }> = {
  "not-found": { status: 404, message: "Conversa ou mensagem não encontrada." },
  forbidden: { status: 403, message: "Só quem escreveu a mensagem (ou o dono do grupo, nos canais) pode apagá-la." },
  empty: { status: 400, message: "Escreva alguma coisa antes de enviar." },
  "too-long": { status: 400, message: `A mensagem passa de ${CHAT_LIMITS.maxChars} caracteres.` },
};

function sendError(res: Response, error: ChatError): void {
  const { status, message } = ERRORS[error];
  res.status(status).json({ error: message });
}

const HEARTBEAT_MS = 20_000;

// GET /api/chat/stream  -> conexão aberta (SSE) com as mensagens novas de todos os canais dos seus grupos.
// Eventos: "ready" (conectou), "message" ({ message }) e "removed" ({ channelId, id }).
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

// POST /api/chat/:channelId/messages  { body }
chatRouter.post("/:channelId/messages", async (req, res, next) => {
  try {
    const auth = req.auth!;
    if (!sendLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Calma! Você está mandando mensagens rápido demais." });
      return;
    }
    const result = await postMessage(getDb(), getMessageStore(), auth, req.params.channelId, req.body?.body);
    if (!result.ok) return sendError(res, result.error);

    const { message, recipients } = result.value;
    getChatHub().publish(recipients, "message", { message });
    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/chat/:channelId/messages/:id  -> quem escreveu ou o dono do grupo
chatRouter.delete("/:channelId/messages/:id", async (req, res, next) => {
  try {
    const id = parseId(req.params.id);
    if (id === undefined) return sendError(res, "not-found");
    const result = await removeMessage(getDb(), getMessageStore(), req.auth!.subjectId, req.params.channelId, id);
    if (!result.ok) return sendError(res, result.error);

    getChatHub().publish(result.value.recipients, "removed", { channelId: req.params.channelId, id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
