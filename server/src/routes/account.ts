import type { Request, Response } from "express";
import { Router } from "express";
import {
  accountOverview,
  cancelPendingContact,
  changePassword,
  changeUsername,
  changePasswordWithCode,
  confirmContactLink,
  isChannel,
  removeContact,
  sendPasswordCode,
  startContactLink,
  type Channel,
  type Outcome,
  type SecurityDeps,
} from "../auth/accountSecurity.js";
import { exportAccount } from "../auth/accountExport.js";
import { createRateLimiter } from "../auth/rateLimit.js";
import { hashToken, listSessions, revokeOtherSessions, revokeSession } from "../auth/sessions.js";
import { confirmTwoFactor, disableTwoFactor, regenerateBackupCodes, startTwoFactor, type TwoFactorDeps } from "../auth/twoFactor.js";
import { updateLiveNames } from "../services/liveNames.js";

const MINUTE = 60 * 1000;
const TOO_MANY = "Muitas tentativas. Aguarde alguns minutos e tente de novo.";

/**
 * Segurança da conta (só contas, nunca convidado): e-mail e celular de recuperação, e senha.
 * Montado atrás de `requireSession` + `requireAccount`. Erros de senha atual/código usam 403/400, nunca 401:
 * 401 com sessão significa "sessão vencida" e o app deslogaria a pessoa.
 */
export function createAccountRouter(deps: SecurityDeps) {
  const router = Router();
  // Por pessoa. `guess`: toda rota que confere a senha atual (impede adivinhar a senha com uma sessão roubada).
  const guess = createRateLimiter({ max: 10, windowMs: 15 * MINUTE });
  const sends = createRateLimiter({ max: 6, windowMs: 60 * MINUTE });
  const codes = createRateLimiter({ max: 15, windowMs: 15 * MINUTE });

  function reply<T extends object>(res: Response, outcome: Outcome<T>): void {
    if (outcome.ok) {
      const { ok: _ok, ...rest } = outcome;
      res.json({ ok: true, ...rest });
    } else {
      res.status(outcome.status).json({ error: outcome.error });
    }
  }
  const limited = (res: Response): void => void res.status(429).json({ error: TOO_MANY });
  const me = (req: Request): string => req.auth!.subjectId;

  // GET /api/account
  router.get("/", (req, res) => {
    const user = deps.db.get().users.find((u) => u.id === me(req));
    if (!user) {
      res.status(404).json({ error: "Conta não encontrada." });
      return;
    }
    res.json(accountOverview(user, deps, (deps.now ?? Date.now)()));
  });

  // E-mail e celular têm as mesmas rotas, mudando só o prefixo: /email/... e /phone/...
  const channels: Channel[] = ["email", "phone"];
  for (const channel of channels) {
    // POST /api/account/<canal>  { value, password } -> manda o código para o endereço/número novo
    router.post(`/${channel}`, async (req, res, next) => {
      try {
        if (!sends.consume(me(req)) || !guess.consume(me(req))) return limited(res);
        const outcome = await startContactLink(deps, me(req), channel, req.body?.value, req.body?.password);
        if (outcome.ok) guess.reset(me(req));
        reply(res, outcome);
      } catch (err) {
        next(err);
      }
    });

    // POST /api/account/<canal>/confirm  { code }
    router.post(`/${channel}/confirm`, async (req, res, next) => {
      try {
        if (!codes.consume(me(req))) return limited(res);
        reply(res, await confirmContactLink(deps, me(req), channel, req.body?.code));
      } catch (err) {
        next(err);
      }
    });

    // POST /api/account/<canal>/cancel  (desiste de um vínculo ainda não confirmado)
    router.post(`/${channel}/cancel`, async (req, res, next) => {
      try {
        await cancelPendingContact(deps, me(req), channel);
        res.json({ ok: true });
      } catch (err) {
        next(err);
      }
    });

    // POST /api/account/<canal>/remove  { password }
    router.post(`/${channel}/remove`, async (req, res, next) => {
      try {
        if (!guess.consume(me(req))) return limited(res);
        const outcome = await removeContact(deps, me(req), channel, req.body?.password);
        if (outcome.ok) guess.reset(me(req));
        reply(res, outcome);
      } catch (err) {
        next(err);
      }
    });
  }

  // POST /api/account/username  { username, password } -> troca o nome (4 a 24 caracteres, uma vez a cada 72 horas)
  router.post("/username", async (req, res, next) => {
    try {
      if (!guess.consume(me(req))) return limited(res);
      const outcome = await changeUsername(deps, me(req), { username: req.body?.username, password: req.body?.password });
      if (outcome.ok) {
        guess.reset(me(req));
        // Quem está numa chamada passa a aparecer com o nome novo (o apelido de cada constelação continua valendo).
        void updateLiveNames(deps.db, me(req), outcome.username);
      }
      reply(res, outcome);
    } catch (err) {
      next(err);
    }
  });

  // ---- Verificação em duas etapas (app autenticador) ----
  const twoFactor = (): TwoFactorDeps => ({ db: deps.db, key: deps.twoFactorKey, now: deps.now });

  // POST /api/account/2fa/setup  { password } -> { secret, secretGrouped, otpauth }  (ainda não vale até confirmar)
  router.post("/2fa/setup", async (req, res, next) => {
    try {
      if (!guess.consume(me(req))) return limited(res);
      const outcome = await startTwoFactor(twoFactor(), me(req), req.body?.password);
      if (outcome.ok) guess.reset(me(req));
      reply(res, outcome);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/2fa/enable  { code } -> { backupCodes }  (os códigos de backup só aparecem esta vez)
  router.post("/2fa/enable", async (req, res, next) => {
    try {
      if (!codes.consume(me(req))) return limited(res);
      reply(res, await confirmTwoFactor(twoFactor(), me(req), req.body?.code));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/2fa/disable  { password, code }
  router.post("/2fa/disable", async (req, res, next) => {
    try {
      if (!guess.consume(me(req)) || !codes.consume(me(req))) return limited(res);
      const outcome = await disableTwoFactor(twoFactor(), me(req), req.body?.password, req.body?.code);
      if (outcome.ok) guess.reset(me(req));
      reply(res, outcome);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/2fa/backup-codes  { password, code } -> { backupCodes }  (gera dez novos; os antigos deixam de valer)
  router.post("/2fa/backup-codes", async (req, res, next) => {
    try {
      if (!guess.consume(me(req)) || !codes.consume(me(req))) return limited(res);
      const outcome = await regenerateBackupCodes(twoFactor(), me(req), req.body?.password, req.body?.code);
      if (outcome.ok) guess.reset(me(req));
      reply(res, outcome);
    } catch (err) {
      next(err);
    }
  });

  // ---- Sessões ativas ----

  // GET /api/account/sessions -> { sessions: [{ id, current, createdAt, lastSeenAt, expiresAt, userAgent, ipHint }] }
  router.get("/sessions", (req, res) => {
    res.json({ sessions: listSessions(deps.db, me(req), hashToken(req.auth!.token), (deps.now ?? Date.now)()) });
  });

  // POST /api/account/sessions/revoke-others -> encerra todas, menos esta
  router.post("/sessions/revoke-others", async (req, res, next) => {
    try {
      res.json({ ok: true, revoked: await revokeOtherSessions(deps.db, me(req), hashToken(req.auth!.token)) });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/account/sessions/:id -> encerra uma sessão (esta não: para sair daqui, use "Sair")
  router.delete("/sessions/:id", async (req, res, next) => {
    try {
      const result = await revokeSession(deps.db, me(req), req.params.id, hashToken(req.auth!.token));
      if (result === "missing") {
        res.status(404).json({ error: "Essa sessão não existe mais." });
      } else if (result === "current") {
        res.status(400).json({ error: "Esta é a sessão em que você está. Para sair daqui, use o botão Sair." });
      } else {
        res.json({ ok: true });
      }
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/export  { password }  -> baixa um JSON com os dados da conta (sem senha nem chaves). Pede a senha de novo.
  router.post("/export", async (req, res, next) => {
    try {
      if (!guess.consume(me(req))) return limited(res);
      const now = (deps.now ?? Date.now)();
      const outcome = await exportAccount(deps.db, me(req), req.body?.password, req.auth!.token, now);
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      guess.reset(me(req));
      const day = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
      res.setHeader("Content-Disposition", `attachment; filename="sirius-call-meus-dados-${day}.json"`);
      res.json(outcome.data);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/password  { currentPassword, newPassword, confirmPassword }
  router.post("/password", async (req, res, next) => {
    try {
      if (!guess.consume(me(req))) return limited(res);
      const outcome = await changePassword(deps, me(req), req.auth!.token, {
        current: req.body?.currentPassword,
        password: req.body?.newPassword,
        confirm: req.body?.confirmPassword,
      });
      if (outcome.ok) guess.reset(me(req));
      reply(res, outcome);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/password/code  { channel: "email" | "phone" }  (manda o código para o contato confirmado)
  router.post("/password/code", async (req, res, next) => {
    try {
      if (!isChannel(req.body?.channel)) {
        res.status(400).json({ error: "Escolha receber o código por e-mail ou por SMS." });
        return;
      }
      if (!sends.consume(me(req))) return limited(res);
      reply(res, await sendPasswordCode(deps, me(req), req.body.channel));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/password/reset  { code, newPassword, confirmPassword }
  router.post("/password/reset", async (req, res, next) => {
    try {
      if (!codes.consume(me(req))) return limited(res);
      reply(
        res,
        await changePasswordWithCode(deps, me(req), req.auth!.token, {
          code: req.body?.code,
          password: req.body?.newPassword,
          confirm: req.body?.confirmPassword,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  return router;
}
