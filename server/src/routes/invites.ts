import { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { findUsableInvite, joinWithInvite, normalizeInviteCode } from "../groups/invites.js";
import { requireSession } from "../middleware/requireSession.js";
import { getDb } from "../storage/database.js";
import { sendGroupError, viewsFor } from "./groups.js";

export const invitesRouter = Router();

// Quem tenta adivinhar códigos esbarra nestes limites (e o código tem ~10^12 combinações).
const previewLimiter = createRateLimiter({ max: 30, windowMs: 15 * 60 * 1000 }); // por IP
const joinLimiter = createRateLimiter({ max: 15, windowMs: 15 * 60 * 1000 }); // por sessão

const INVALID = "Convite inválido ou expirado.";

// GET /api/invites/:code  -> { groupName }
// Sem login: a tela de entrada usa isto para mostrar "você foi convidado para o grupo X".
invitesRouter.get("/:code", (req, res) => {
  if (!previewLimiter.consume(req.ip ?? "desconhecido")) {
    res.status(429).json({ error: "Muitas tentativas. Tente de novo mais tarde." });
    return;
  }
  const code = normalizeInviteCode(req.params.code);
  const found = code ? findUsableInvite(getDb(), code) : null;
  if (!found) {
    res.status(404).json({ error: INVALID });
    return;
  }
  res.json({ groupName: found.group.name });
});

// POST /api/invites/join  { code }  -> { group, alreadyMember }
// Conta ou convidado: qualquer pessoa logada entra num grupo com um convite válido.
invitesRouter.post("/join", requireSession, async (req, res, next) => {
  try {
    const auth = req.auth!;
    if (!joinLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
      return;
    }

    const code = normalizeInviteCode(req.body?.code);
    if (!code) {
      res.status(404).json({ error: INVALID });
      return;
    }

    const result = await joinWithInvite(getDb(), auth.subjectId, code);
    if (!result.ok) {
      if (result.error === "not-found") res.status(404).json({ error: INVALID });
      else sendGroupError(res, result.error);
      return;
    }

    const group = (await viewsFor(auth.subjectId)).find((g) => g.id === result.value.group.id);
    res.json({ group, alreadyMember: result.value.alreadyMember });
  } catch (err) {
    next(err);
  }
});
