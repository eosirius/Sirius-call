import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { requireAccount, requireSession } from "../middleware/requireSession.js";
import { addNativeToken, dropNativeTokens, nativeProviders } from "../push/native.js";
import { pushPublicKey } from "../push/push.js";
import { getDb } from "../storage/database.js";
import { subscribeWebPush, unsubscribeWebPush } from "./notifications.js";

/**
 * Registro de aparelhos para o aviso com o app fechado, um caminho por tipo de aparelho (veja push/native.ts):
 *   POST|DELETE /api/push/vapid  { endpoint, keys }   navegador e PWA (Chrome, Firefox, Safari do iPhone, Edge): Web Push
 *   POST|DELETE /api/push/fcm    { token }            app Android nativo (token do Firebase)
 *   POST|DELETE /api/push/apns   { token }            app iOS nativo (ainda não existe; token do APNs em hexadecimal)
 *   GET         /api/push/status                      o que o servidor sabe enviar e quantos aparelhos a conta tem
 * Só conta (convidado não recebe aviso com o app fechado). O servidor confere o formato do token; quem diz se ele vale
 * de verdade é o FCM/APNs no primeiro envio (token morto é apagado).
 */
export const pushRouter = Router();
pushRouter.use(requireSession, requireAccount);

const registerLimiter = createRateLimiter({ max: 10, windowMs: 60 * 60 * 1000 });

pushRouter.get("/status", (req, res) => {
  const user = getDb().get().users.find((u) => u.id === req.auth!.subjectId);
  res.json({
    providers: { web: pushPublicKey() !== null, ...nativeProviders() },
    deviceCounts: {
      web: user?.pushSubs?.length ?? 0,
      fcm: user?.nativePush?.filter((d) => d.kind === "fcm").length ?? 0,
      apns: user?.nativePush?.filter((d) => d.kind === "apns").length ?? 0,
    },
  });
});

pushRouter.post("/vapid", subscribeWebPush);
pushRouter.delete("/vapid", unsubscribeWebPush);

for (const kind of ["fcm", "apns"] as const) {
  pushRouter.post(`/${kind}`, async (req, res, next) => {
    try {
      if (!nativeProviders()[kind]) {
        res.status(503).json({ error: "Este tipo de aviso não está configurado neste servidor." });
        return;
      }
      if (!registerLimiter.consume(`${kind}:${req.auth!.subjectId}`)) {
        res.status(429).json({ error: "Muitas tentativas. Tente de novo mais tarde." });
        return;
      }
      const problem = await addNativeToken(getDb(), req.auth!.subjectId, kind, req.body?.token, req.header?.("user-agent"), Date.now());
      if (problem) {
        res.status(400).json({ error: problem });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  pushRouter.delete(`/${kind}`, async (req, res, next) => {
    try {
      const token = req.body?.token;
      if (typeof token === "string") await dropNativeTokens(getDb(), req.auth!.subjectId, kind, [token]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });
}
