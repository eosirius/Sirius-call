import type { Response } from "express";
import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { getChatHub } from "../chat/hub.js";
import { createCallRegistry, isCallRoom, type CallError, type CallEvents, type CallRegistry } from "../calls/calls.js";
import { USER_ID } from "../friends/friends.js";
import { closeRoom, getRoomSnapshot } from "../services/livekit.js";
import { getDb } from "../storage/database.js";

export const callsRouter = Router();

// Ligar sem parar é incômodo (e abuso): 8 ligações por minuto por pessoa.
const inviteLimiter = createRateLimiter({ max: 8, windowMs: 60_000 });

const ERRORS: Record<CallError, { status: number; message: string }> = {
  self: { status: 400, message: "Você não pode ligar para si mesmo." },
  "not-friends": { status: 403, message: "Só dá para ligar para amigos." },
  offline: { status: 409, message: "Essa pessoa está offline agora." },
  busy: { status: 409, message: "Você ou a pessoa já está numa ligação." },
  "not-found": { status: 404, message: "Ligação não encontrada (talvez já tenha acabado)." },
  forbidden: { status: 403, message: "Quem recebe a ligação recusa em vez de cancelar." },
  "bad-state": { status: 409, message: "Essa ligação já foi atendida." },
};

function sendError(res: Response, error: CallError): void {
  const { status, message } = ERRORS[error];
  res.status(status).json({ error: message });
}

const events: CallEvents = {
  update(view, forId) {
    getChatHub().publish([forId], "call", { type: "update", call: view });
  },
  ended(callId, reason, forId, peerName) {
    getChatHub().publish([forId], "call", { type: "ended", id: callId, reason, peerName });
  },
  closeRoom(room) {
    void closeRoom(room);
  },
};

let shared: CallRegistry | null = null;

/** O registro das ligações em andamento (um só por servidor). */
export function getCallRegistry(): CallRegistry {
  return (shared ??= createCallRegistry(getDb(), events, (id) => getChatHub().count(id) > 0));
}

/** Passa o relógio das ligações a cada poucos segundos (toque que ninguém atendeu, sala que ficou vazia). */
export function startCallSweeper(): void {
  const timer = setInterval(() => {
    void (async () => {
      const registry = getCallRegistry();
      if (registry.size() === 0) return;
      let occupancy: Map<string, number> | null = null;
      try {
        occupancy = new Map((await getRoomSnapshot()).filter((r) => isCallRoom(r.name)).map((r) => [r.name, r.participants.length]));
      } catch {
        // Sem LiveKit agora: só o relógio do toque anda.
      }
      registry.sweep(occupancy);
    })();
  }, 5_000);
  timer.unref();
}

// GET /api/calls/current -> { call: CallView | null }   (a ligação em que estou, para retomar depois de recarregar)
callsRouter.get("/current", (req, res) => {
  res.json({ call: getCallRegistry().current(req.auth!.subjectId) });
});

// POST /api/calls/invite { userId } -> { call }   (só entre amigos; a pessoa precisa estar com o app aberto)
callsRouter.post("/invite", (req, res) => {
  const me = req.auth!.subjectId;
  const userId: unknown = req.body?.userId;
  if (typeof userId !== "string" || !USER_ID.test(userId)) {
    res.status(400).json({ error: "Escolha um amigo para ligar." });
    return;
  }
  if (!inviteLimiter.consume(me)) {
    res.status(429).json({ error: "Você ligou muitas vezes seguidas. Espere um minutinho." });
    return;
  }
  const result = getCallRegistry().invite(me, userId);
  if (!result.ok) return sendError(res, result.error);
  res.json({ call: result.value });
});

// POST /api/calls/:id/answer { accept: boolean } -> { call: CallView | null }   (quem recebeu)
callsRouter.post("/:id/answer", (req, res) => {
  const accept = req.body?.accept;
  if (typeof accept !== "boolean") {
    res.status(400).json({ error: "Diga se atendeu ou recusou." });
    return;
  }
  const result = getCallRegistry().answer(req.auth!.subjectId, req.params.id, accept);
  if (!result.ok) return sendError(res, result.error);
  res.json({ call: result.value });
});

// POST /api/calls/:id/end -> { ok: true }   (cancelar enquanto toca, ou desligar)
callsRouter.post("/:id/end", (req, res) => {
  const result = getCallRegistry().hangup(req.auth!.subjectId, req.params.id);
  if (!result.ok) return sendError(res, result.error);
  res.json({ ok: true });
});

