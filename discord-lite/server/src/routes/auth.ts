import type { Request, Response } from "express";
import { Router } from "express";
import { registerUser, verifyLogin } from "../auth/accounts.js";
import { createRateLimiter } from "../auth/rateLimit.js";
import { createSession, deleteSession, GUEST_ID_PREFIX, newId, SESSION_TTL_MS } from "../auth/sessions.js";
import { isTwoFactorOn, useSecondFactor } from "../auth/twoFactor.js";
import { passwordFormatProblem } from "../auth/passwordRules.js";
import { NEW_USERNAME_RULE, parseAccountUsername, parseNewAccountUsername, sanitizeUsername } from "../lib/validate.js";
import { isOrionId, presetAvatar } from "../profile/avatars.js";
import { getAvatar, getBadge, getBanner, getFrame } from "../profile/profile.js";
import { requireSession } from "../middleware/requireSession.js";
import { getDb } from "../storage/database.js";

// Cadastro e convidado: por IP. Login: pelo nome de usuário (protege cada conta contra adivinhação).
const signupLimiter = createRateLimiter({ max: 20, windowMs: 60 * 60 * 1000 });
const loginLimiter = createRateLimiter({ max: 10, windowMs: 15 * 60 * 1000 });
// Login também por IP: quem testa a mesma senha em muitas contas diferentes (ou senhas vazadas de outro site) esbarra aqui.
// Alto o bastante para uma casa ou república inteira entrar na mesma rede.
const loginIpLimiter = createRateLimiter({ max: 60, windowMs: 15 * 60 * 1000 });

/** Libera o limite de tentativas de login de uma conta (usado depois de redefinir a senha por código). */
export function clearLoginLimit(usernameKey: string): void {
  loginLimiter.reset(usernameKey);
}

/** O endereço de rede com o final apagado (ex.: "187.12.34.x"): serve para a pessoa reconhecer uma sessão, sem guardar o IP inteiro. */
export function maskIp(ip: string | undefined): string | undefined {
  if (!ip) return undefined;
  const v4 = /(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(ip);
  if (v4) return `${v4[1]}.x`;
  if (ip.includes(":")) return `${ip.split(":").slice(0, 4).join(":")}:…`;
  return undefined;
}

/** De onde veio o pedido (navegador e rede), para a lista de sessões ativas. */
function originOf(req: Request): { userAgent?: string; ipHint?: string } {
  const userAgent = req.header?.("user-agent");
  return { ...(userAgent ? { userAgent } : {}), ...(maskIp(req.ip) ? { ipHint: maskIp(req.ip) } : {}) };
}

interface PublicSession {
  token: string;
  kind: "user" | "guest";
  displayName: string;
  expiresAt: number;
  /** Id da pessoa: o app usa para reconhecer as próprias mensagens no chat. */
  id: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
}

/** Boneco de Órion escolhido já na tela de entrada (opcional). `undefined` = não escolheu; `false` = valor inválido. */
function parseSignupAvatar(input: unknown): string | null | false {
  if (input === undefined || input === null || input === "") return null;
  return isOrionId(input) ? presetAvatar(input) : false;
}

/**
 * Cadastro, convidado, login, sessão atual e logout. Não há mais código de acesso: criar conta e entrar como
 * convidado são abertos a qualquer pessoa, limitados por IP (`signupLimiter`).
 */
export function createAuthRouter(options: { twoFactorKey?: string } = {}) {
  const router = Router();

  function limitedByIp(req: Request, res: Response): boolean {
    if (signupLimiter.consume(req.ip ?? "desconhecido")) return false;
    res.status(429).json({ error: "Muitas tentativas. Tente de novo mais tarde." });
    return true;
  }

  // POST /api/auth/register  { username, password }
  router.post("/register", async (req, res, next) => {
    try {
      if (limitedByIp(req, res)) return;

      const username = parseNewAccountUsername(req.body?.username);
      const passwordProblem = passwordFormatProblem(req.body?.password);
      if (!username) {
        res.status(400).json({ error: NEW_USERNAME_RULE });
        return;
      }
      if (passwordProblem) {
        res.status(400).json({ error: passwordProblem });
        return;
      }
      const password = req.body.password as string;

      const avatar = parseSignupAvatar(req.body?.avatar);
      if (avatar === false) {
        res.status(400).json({ error: "Avatar inválido." });
        return;
      }

      const user = await registerUser(getDb(), username, password, Date.now(), avatar);
      if (!user) {
        res.status(409).json({ error: "Esse nome de usuário já está em uso." });
        return;
      }

      const { token, session } = await createSession(
        getDb(),
        { kind: "user", subjectId: user.id, displayName: user.username, ...originOf(req) },
        SESSION_TTL_MS.user
      );
      res.status(201).json(toPublic(token, session, avatar));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/login  { username, password }
  router.post("/login", async (req, res, next) => {
    try {
      const username = parseAccountUsername(req.body?.username);
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const invalid = () => res.status(401).json({ error: "Usuário ou senha incorretos." });
      if (!username || password.length === 0 || password.length > 128) {
        invalid();
        return;
      }

      if (!loginIpLimiter.consume(req.ip ?? "desconhecido")) {
        res.status(429).json({ error: "Muitas tentativas deste endereço. Aguarde alguns minutos." });
        return;
      }
      const key = username.toLowerCase();
      if (!loginLimiter.consume(key)) {
        res.status(429).json({ error: "Muitas tentativas para esta conta. Aguarde alguns minutos." });
        return;
      }

      const user = await verifyLogin(getDb(), username, password);
      if (!user) {
        invalid();
        return;
      }

      // Verificação em duas etapas: com a senha certa, o app pede o código (nada de sessão ainda, e o limite de tentativas
      // continua contando: só zera quando a entrada termina de verdade).
      if (isTwoFactorOn(user)) {
        const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
        if (!code) {
          res.json({ twoFactorRequired: true });
          return;
        }
        if ((await useSecondFactor({ db: getDb(), key: options.twoFactorKey }, user, code)) !== "ok") {
          res.status(401).json({ error: "Código incorreto. Use o código do app autenticador ou um código de backup." });
          return;
        }
      }
      loginLimiter.reset(key);

      const { token, session } = await createSession(
        getDb(),
        { kind: "user", subjectId: user.id, displayName: user.username, ...originOf(req) },
        SESSION_TTL_MS.user
      );
      res.json(toPublic(
          token,
          session,
          user.avatar ?? null,
          getBanner(getDb(), { kind: "user", subjectId: user.id }),
          getFrame(getDb(), { kind: "user", subjectId: user.id }),
          getBadge(getDb(), { kind: "user", subjectId: user.id })
        ));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/guest  { displayName }
  router.post("/guest", async (req, res, next) => {
    try {
      if (limitedByIp(req, res)) return;

      const displayName = sanitizeUsername(req.body?.displayName);
      if (!displayName) {
        res.status(400).json({ error: "Nome inválido (use de 1 a 24 caracteres)." });
        return;
      }

      const avatar = parseSignupAvatar(req.body?.avatar);
      if (avatar === false) {
        res.status(400).json({ error: "Avatar inválido." });
        return;
      }

      const { token, session } = await createSession(
        getDb(),
        { kind: "guest", subjectId: newId(GUEST_ID_PREFIX), displayName, avatar, ...originOf(req) },
        SESSION_TTL_MS.guest
      );
      res.status(201).json(toPublic(token, session, avatar));
    } catch (err) {
      next(err);
    }
  });

  // GET /api/auth/me  -> a sessão atual (o client usa para saber se continua logado)
  router.get("/me", requireSession, (req, res) => {
    const auth = req.auth!;
    res.json({
      id: auth.subjectId,
      kind: auth.kind,
      displayName: auth.displayName,
      avatar: getAvatar(getDb(), auth),
      banner: getBanner(getDb(), auth),
      frame: getFrame(getDb(), auth),
      badge: getBadge(getDb(), auth),
    });
  });

  // POST /api/auth/logout
  router.post("/logout", requireSession, async (req, res, next) => {
    try {
      await deleteSession(getDb(), req.auth!.token);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

function toPublic(
  token: string,
  session: { kind: "user" | "guest"; subjectId: string; displayName: string; expiresAt: number },
  avatar: string | null,
  banner: string | null = null,
  frame: string | null = null,
  badge: string | null = null
): PublicSession {
  return {
    token,
    kind: session.kind,
    displayName: session.displayName,
    expiresAt: session.expiresAt,
    id: session.subjectId,
    avatar,
    banner,
    frame,
    badge,
  };
}
