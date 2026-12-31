import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { getMessageStore } from "../chat/store.js";
import { recentMentions } from "../search/mentions.js";
import { getDb } from "../storage/database.js";

export const mentionsRouter = Router();

// Cada abertura da caixa varre os canais da pessoa: 20 por minuto sobra para quem clica no botão.
const limiter = createRateLimiter({ max: 20, windowMs: 60_000 });

// GET /api/mentions -> { mentions: MessageHit[] } (as 30 mais recentes que citam a pessoa; só onde ela já pode ler)
mentionsRouter.get("/", async (req, res, next) => {
  try {
    if (!limiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitos pedidos seguidos. Espere um instante." });
      return;
    }
    res.json({ mentions: await recentMentions(getDb(), getMessageStore(), req.auth!.subjectId) });
  } catch (err) {
    next(err);
  }
});
