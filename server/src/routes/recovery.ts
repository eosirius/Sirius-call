import type { Request } from "express";
import { Router } from "express";
import { findAccount, isChannel, requestPasswordReset, resetForgottenPassword, type SecurityDeps } from "../auth/accountSecurity.js";
import { createRateLimiter } from "../auth/rateLimit.js";
import { clearLoginLimit } from "./auth.js";

const MINUTE = 60 * 1000;
const TOO_MANY = "Muitas tentativas. Aguarde alguns minutos e tente de novo.";

function identifierOf(req: Request): string {
  const value = req.body?.identifier;
  return typeof value === "string" ? value.trim().toLowerCase().slice(0, 254) : "";
}

/**
 * "Esqueci minha senha": rotas públicas (sem login). Limites por IP e por identificador (nome ou e-mail digitado),
 * além das 5 tentativas por código (auth/codes.ts).
 */
export function createRecoveryRouter(deps: SecurityDeps) {
  const router = Router();
  const forgotIp = createRateLimiter({ max: 10, windowMs: 60 * MINUTE });
  const forgotId = createRateLimiter({ max: 5, windowMs: 60 * MINUTE });
  const resetIp = createRateLimiter({ max: 30, windowMs: 15 * MINUTE });
  const resetId = createRateLimiter({ max: 10, windowMs: 15 * MINUTE });

  // POST /api/auth/forgot  { identifier, channel?: "email" | "phone" }  -> { status: "sent" | "no-contact", channel, ttlMinutes }
  router.post("/forgot", async (req, res, next) => {
    try {
      const id = identifierOf(req);
      if (id.length === 0) {
        res.status(400).json({ error: "Digite o seu nome de usuário, e-mail ou celular." });
        return;
      }
      if (!forgotIp.consume(req.ip ?? "desconhecido") || !forgotId.consume(id)) {
        res.status(429).json({ error: TOO_MANY });
        return;
      }
      const channel = req.body?.channel === undefined ? "email" : req.body.channel;
      if (!isChannel(channel)) {
        res.status(400).json({ error: "Escolha receber o código por e-mail ou por SMS." });
        return;
      }
      const outcome = await requestPasswordReset(deps, id, channel);
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ status: outcome.result, channel, ttlMinutes: outcome.ttlMinutes });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/reset  { identifier, code, newPassword, confirmPassword }
  router.post("/reset", async (req, res, next) => {
    try {
      const id = identifierOf(req);
      if (!resetIp.consume(req.ip ?? "desconhecido") || !resetId.consume(id || "vazio")) {
        res.status(429).json({ error: TOO_MANY });
        return;
      }
      const account = findAccount(deps.db, id);
      const outcome = await resetForgottenPassword(deps, id, {
        code: req.body?.code,
        password: req.body?.newPassword,
        confirm: req.body?.confirmPassword,
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      // Quem acabou de redefinir a senha pode ter travado o login por tentativas: libera.
      if (account) clearLoginLimit(account.usernameKey);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
