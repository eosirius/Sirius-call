import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { getMessageStore } from "../chat/store.js";
import { searchAll } from "../search/search.js";
import { getDb } from "../storage/database.js";

export const searchRouter = Router();

// A busca varre mensagens: 40 por minuto por pessoa é de sobra para quem digita (o app espera a pessoa parar de digitar).
const limiter = createRateLimiter({ max: 40, windowMs: 60_000 });

// GET /api/search?q=texto[&groupId=id]
//   -> { query, messages: [...], people: [...], channels: [...], roles: [...] }
// Só procura onde a pessoa já pode ler (suas constelações e conversas diretas). Menos de 2 letras: tudo vazio.
searchRouter.get("/", async (req, res, next) => {
  try {
    if (!limiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas buscas seguidas. Espere um instante." });
      return;
    }
    const groupId = typeof req.query.groupId === "string" && req.query.groupId.length <= 64 ? req.query.groupId : undefined;
    res.json(await searchAll(getDb(), getMessageStore(), req.auth!.subjectId, req.query.q, groupId));
  } catch (err) {
    next(err);
  }
});
