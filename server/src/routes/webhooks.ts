import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { announceNewMessage } from "../push/announce.js";
import { getMessageStore } from "../chat/store.js";
import { postWebhookMessage } from "../chat/webhookPost.js";
import { findWebhook, touchWebhook } from "../groups/webhooks.js";
import { getDb } from "../storage/database.js";

// POST /api/webhooks/:id/:token  { content, username? }   (sem sessão: o endereço secreto é a credencial)
// Respostas: 201 { id } | 400 texto vazio ou longo | 404 endereço inválido (id, token ou canal: sempre a mesma resposta) | 429 devagar.
export const webhooksRouter = Router();

const failures = createRateLimiter({ max: 20, windowMs: 5 * 60_000 }); // tentativas com endereço errado, por IP
const perWebhook = createRateLimiter({ max: 10, windowMs: 60_000 }); // mensagens por minuto de cada webhook

webhooksRouter.post("/:id/:token", async (req, res, next) => {
  try {
    const ip = req.ip ?? "?";
    if (failures.isLimited(ip)) {
      res.status(429).json({ error: "Muitas tentativas com endereço inválido. Espere alguns minutos." });
      return;
    }
    const found = findWebhook(getDb(), req.params.id, req.params.token);
    if (!found) {
      failures.consume(ip);
      res.status(404).json({ error: "Webhook não encontrado." });
      return;
    }
    if (!perWebhook.consume(found.webhook.id)) {
      res.set("Retry-After", "10").status(429).json({ error: "Este webhook está mandando mensagens rápido demais (até 10 por minuto)." });
      return;
    }
    const content: unknown = req.body?.content;
    const result = await postWebhookMessage(getDb(), getMessageStore(), found, content, req.body?.username);
    if (!result.ok) {
      const tooLong = result.error === "too-long";
      res.status(400).json({ error: tooLong ? "O texto passa do limite de caracteres." : "Mande o texto em \"content\"." });
      return;
    }
    announceNewMessage(result.value.message, result.value.recipients);
    void touchWebhook(getDb(), found.group.id, found.webhook.id).catch(() => undefined);
    res.status(201).json({ id: result.value.message.id });
  } catch (err) {
    next(err);
  }
});
