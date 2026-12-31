import type { Response } from "express";
import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { answerDmRequest, dmAccess, dmChannelId, markDmRead } from "../friends/dm.js";
import {
  acceptRequest,
  blockUser,
  findUserByUsername,
  removeRelation,
  sendRequest,
  isPresence,
  PRESENCE_MAX_MINUTES,
  setPresence,
  shareGroup,
  unblockUser,
  USER_ID,
  type FriendError,
} from "../friends/friends.js";
import { notifyFriendsChanged, notifyFriendsOfPresence } from "../friends/notify.js";
import { buildFriendsOverview } from "../friends/view.js";
import { getChatHub } from "../chat/hub.js";
import { parseAccountUsername } from "../lib/validate.js";
import { getRoomSnapshot } from "../services/livekit.js";
import { getDb } from "../storage/database.js";

export const friendsRouter = Router();

// Pedir amizade em massa é spam: 15 pedidos por hora por pessoa.
const requestLimiter = createRateLimiter({ max: 15, windowMs: 60 * 60 * 1000 });

const ERRORS: Record<FriendError, { status: number; message: string }> = {
  "not-found": { status: 404, message: "Não encontrei essa conta." },
  self: { status: 400, message: "Você não pode adicionar a si mesmo." },
  "already-friends": { status: 409, message: "Vocês já são amigos." },
  "already-sent": { status: 409, message: "Você já enviou um pedido para essa conta." },
  blocked: { status: 409, message: "Você bloqueou essa conta. Desbloqueie para enviar um pedido." },
  limit: { status: 409, message: "Limite atingido (até 20 pedidos enviados esperando resposta e 100 bloqueios)." },
  "friends-full": { status: 409, message: "Você chegou ao limite de 100 amigos. Remova alguém para adicionar outra pessoa." },
  "target-full": { status: 409, message: "Essa pessoa já chegou ao limite de 100 amigos." },
};

function sendError(res: Response, error: FriendError): void {
  const { status, message } = ERRORS[error];
  res.status(status).json({ error: message });
}

/** O id de conta vindo da URL, ou null se não tem o formato certo. */
function userIdParam(value: unknown): string | null {
  return typeof value === "string" && USER_ID.test(value) ? value : null;
}

/** A visão completa da aba Amigos de quem pediu. */
async function overviewFor(subjectId: string) {
  let rooms: Awaited<ReturnType<typeof getRoomSnapshot>> = [];
  try {
    rooms = await getRoomSnapshot();
  } catch (err) {
    // Quem está em chamada é só um complemento: sem o LiveKit a lista continua, só sem esse status.
    console.error("Não consegui consultar o LiveKit (status dos amigos):", err);
  }
  const hub = getChatHub();
  return buildFriendsOverview(getDb(), subjectId, rooms, (id) => hub.count(id) > 0);
}

// GET /api/friends -> { presence, friends, incoming, outgoing, blocked, attention }
friendsRouter.get("/", async (req, res, next) => {
  try {
    res.json(await overviewFor(req.auth!.subjectId));
  } catch (err) {
    next(err);
  }
});

// POST /api/friends/requests  { username } ou { userId }  -> pede amizade (aceita na hora se a pessoa já tinha pedido a você)
friendsRouter.post("/requests", async (req, res, next) => {
  try {
    const me = req.auth!.subjectId;
    if (!requestLimiter.consume(me)) {
      res.status(429).json({ error: "Muitos pedidos seguidos. Tente de novo mais tarde." });
      return;
    }
    const db = getDb();
    let targetId: string | null = null;
    if (typeof req.body?.userId === "string") {
      // Pela tripulação: só vale entre quem está no mesmo grupo.
      const id = userIdParam(req.body.userId);
      targetId = id && shareGroup(db, me, id) ? id : null;
    } else {
      const username = parseAccountUsername(req.body?.username);
      targetId = username ? (findUserByUsername(db, username)?.id ?? null) : null;
    }
    if (!targetId) return sendError(res, "not-found");

    const result = await sendRequest(db, me, targetId);
    if (!result.ok) return sendError(res, result.error);
    if (result.value.stored) notifyFriendsChanged([me, targetId], result.value.state === "accepted" ? "accepted" : "request");
    res.status(201).json({ state: result.value.state });
  } catch (err) {
    next(err);
  }
});

// PUT /api/friends/status  { status: "online" | "idle" | "dnd" | "invisible", minutes?: 1..10080 }
// `minutes` = por quanto tempo vale antes de voltar a "online" (o menu oferece 15, 60, 180, 480 e 1440); sem ele vale até a pessoa mudar.
friendsRouter.put("/status", async (req, res, next) => {
  try {
    const status = req.body?.status;
    if (!isPresence(status)) {
      res.status(400).json({ error: 'Status inválido (use "online", "idle", "dnd" ou "invisible").' });
      return;
    }
    const minutes = req.body?.minutes;
    if (minutes !== undefined && minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > PRESENCE_MAX_MINUTES)) {
      res.status(400).json({ error: "Duração inválida (de 1 minuto a 7 dias)." });
      return;
    }
    const until = await setPresence(getDb(), req.auth!.subjectId, status, minutes ?? undefined);
    notifyFriendsOfPresence(req.auth!.subjectId);
    res.json({ presence: status, presenceUntil: until });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/friends/blocks/:userId  -> desbloqueia
friendsRouter.delete("/blocks/:userId", async (req, res, next) => {
  try {
    const id = userIdParam(req.params.userId);
    if (!id || !(await unblockUser(getDb(), req.auth!.subjectId, id))) return sendError(res, "not-found");
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/friends/:userId/accept  -> aceita o pedido que essa pessoa enviou
friendsRouter.post("/:userId/accept", async (req, res, next) => {
  try {
    const me = req.auth!.subjectId;
    const id = userIdParam(req.params.userId);
    if (!id) return sendError(res, "not-found");
    const result = await acceptRequest(getDb(), me, id);
    if (!result.ok) return sendError(res, result.error);
    notifyFriendsChanged([me, id], "accepted");
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/friends/:userId/dm/accept | decline  -> responde a solicitação de mensagem de quem não é amigo.
// Aceitar libera a conversa (sem virar amizade); recusar esconde a conversa e a pessoa não consegue mandar mais mensagens.
for (const action of ["accept", "decline"] as const) {
  friendsRouter.post(`/:userId/dm/${action}`, async (req, res, next) => {
    try {
      const me = req.auth!.subjectId;
      const id = userIdParam(req.params.userId);
      if (!id || !(await answerDmRequest(getDb(), me, dmChannelId(me, id), action === "accept"))) return sendError(res, "not-found");
      notifyFriendsChanged([me, id], "message-request");
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });
}

// POST /api/friends/:userId/block  -> bloqueia (desfaz amizade e pedidos)
friendsRouter.post("/:userId/block", async (req, res, next) => {
  try {
    const me = req.auth!.subjectId;
    const id = userIdParam(req.params.userId);
    if (!id) return sendError(res, "not-found");
    const result = await blockUser(getDb(), me, id);
    if (!result.ok) return sendError(res, result.error);
    notifyFriendsChanged([me, id], "removed");
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/friends/:userId/read  -> abri a conversa direta com essa pessoa: zera as não lidas
friendsRouter.post("/:userId/read", async (req, res, next) => {
  try {
    const me = req.auth!.subjectId;
    const id = userIdParam(req.params.userId);
    const channelId = id ? dmChannelId(me, id) : null;
    if (!id || !channelId || !dmAccess(getDb(), me, channelId)) return sendError(res, "not-found");
    await markDmRead(getDb(), channelId, me);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/friends/:userId  -> desfaz a amizade, recusa o pedido recebido ou cancela o enviado
friendsRouter.delete("/:userId", async (req, res, next) => {
  try {
    const me = req.auth!.subjectId;
    const id = userIdParam(req.params.userId);
    if (!id) return sendError(res, "not-found");
    const result = await removeRelation(getDb(), me, id);
    if (!result.ok) return sendError(res, result.error);
    notifyFriendsChanged([me, id], "removed");
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

