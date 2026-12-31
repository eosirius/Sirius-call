import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { applyPatch, parsePatch, prefsOf } from "../notify/prefs.js";
import { nativeProviders } from "../push/native.js";
import { addSubscription, dropSubscription, pushPublicKey } from "../push/push.js";
import type { NextFunction, Request, Response } from "express";
import { requireAccount, requireSession } from "../middleware/requireSession.js";
import { getDb } from "../storage/database.js";

export const notificationsRouter = Router();
notificationsRouter.use(requireSession, requireAccount);

const subscribeLimiter = createRateLimiter({ max: 10, windowMs: 60 * 60 * 1000 });
const prefsLimiter = createRateLimiter({ max: 30, windowMs: 60 * 1000 });

// GET /api/notifications -> { prefs, push: { available, publicKey, devices, providers, deviceCounts } }
// `available`: o servidor tem as chaves VAPID (sem elas não há Web Push). `providers`: o que o servidor sabe enviar
// (web = VAPID, fcm = app Android, apns = app iOS). `deviceCounts`: aparelhos desta conta por tipo.
notificationsRouter.get("/", (req, res) => {
  const user = getDb().get().users.find((u) => u.id === req.auth!.subjectId);
  res.json({
    prefs: prefsOf(user),
    push: {
      available: pushPublicKey() !== null,
      publicKey: pushPublicKey(),
      devices: (user?.pushSubs?.length ?? 0) + (user?.nativePush?.length ?? 0),
      providers: { web: pushPublicKey() !== null, ...nativeProviders() },
      deviceCounts: {
        web: user?.pushSubs?.length ?? 0,
        fcm: user?.nativePush?.filter((d) => d.kind === "fcm").length ?? 0,
        apns: user?.nativePush?.filter((d) => d.kind === "apns").length ?? 0,
      },
    },
  });
});

// PUT /api/notifications  { dm?, groups?: { <id>: nível | null }, channels?: { <id>: nível | null } }  -> { prefs }
notificationsRouter.put("/", async (req, res, next) => {
  try {
    if (!prefsLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas mudanças seguidas. Aguarde um instante." });
      return;
    }
    const patch = parsePatch(getDb(), req.auth!.subjectId, req.body);
    if (typeof patch === "string") {
      res.status(400).json({ error: patch });
      return;
    }
    const prefs = await applyPatch(getDb(), req.auth!.subjectId, patch);
    if (!prefs) {
      res.status(404).json({ error: "Conta não encontrada." });
      return;
    }
    res.json({ prefs });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/push  { endpoint, keys: { p256dh, auth } }  (a inscrição que o navegador do aparelho criou)
// (também em POST /api/push/vapid, o mesmo código, veja routes/push.ts)
export async function subscribeWebPush(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (pushPublicKey() === null) {
      res.status(503).json({ error: "O aviso com o app fechado não está configurado neste servidor." });
      return;
    }
    if (!subscribeLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas tentativas. Tente de novo mais tarde." });
      return;
    }
    const problem = await addSubscription(getDb(), req.auth!.subjectId, req.body ?? {}, req.header?.("user-agent"), Date.now());
    if (problem) {
      res.status(400).json({ error: problem });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
notificationsRouter.post("/push", subscribeWebPush);

// DELETE /api/notifications/push  { endpoint }
export async function unsubscribeWebPush(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await dropSubscription(getDb(), req.auth!.subjectId, req.body?.endpoint);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}
notificationsRouter.delete("/push", unsubscribeWebPush);
