import express, { Router, type NextFunction, type Request, type Response } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { isOrionId, photoAvatar, photoKeyOf, presetAvatar } from "../profile/avatars.js";
import { getPhotoStore, PHOTO_MAX_BYTES } from "../profile/photoStore.js";
import { bannerOverview, isBannerId, isBannerUnlocked, ageDays } from "../profile/banners.js";
import { getBanner, getPublicProfile, setAvatar, setBanner } from "../profile/profile.js";
import { requireAccount } from "../middleware/requireSession.js";
import { updateLiveProfile } from "../services/livekit.js";
import { getDb } from "../storage/database.js";

export const profileRouter = Router();

// Cada troca de foto grava um arquivo: limite por pessoa para ninguém encher o disco.
const photoLimiter = createRateLimiter({ max: 20, windowMs: 60 * 60 * 1000 });

/** Grava o avatar novo, apaga a foto anterior (se havia) e avisa quem já está numa chamada. */
async function applyAvatar(req: Request, res: Response, avatar: string | null): Promise<void> {
  const auth = req.auth!;
  const previous = await setAvatar(getDb(), auth, avatar);

  const oldKey = photoKeyOf(previous);
  if (oldKey && oldKey !== photoKeyOf(avatar)) await getPhotoStore().remove(oldKey);

  await updateLiveProfile(auth.subjectId, getPublicProfile(getDb(), auth));
  res.json({ avatar });
}

// PUT /api/profile/avatar  { preset: "rigel" }   -> escolhe um boneco de Órion (conta ou convidado)
profileRouter.put("/avatar", async (req, res, next) => {
  try {
    const preset: unknown = req.body?.preset;
    if (!isOrionId(preset)) {
      res.status(400).json({ error: "Boneco inválido." });
      return;
    }
    await applyAvatar(req, res, presetAvatar(preset));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/profile/avatar  -> remove o avatar (volta a mostrar a inicial do nome)
profileRouter.delete("/avatar", async (req, res, next) => {
  try {
    await applyAvatar(req, res, null);
  } catch (err) {
    next(err);
  }
});

const readImage = express.raw({ type: ["image/jpeg", "image/webp"], limit: PHOTO_MAX_BYTES });

/** Lê o corpo como bytes; se for grande demais ou de outro tipo, responde com uma mensagem clara. */
function imageBody(req: Request, res: Response, next: NextFunction): void {
  readImage(req, res, (err?: unknown) => {
    if (err) {
      const tooLarge = (err as { status?: number }).status === 413;
      res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? "Foto grande demais." : "Não foi possível ler a foto." });
      return;
    }
    next();
  });
}

// PUT /api/profile/photo  (corpo = a imagem em JPEG ou WebP, já reduzida pelo app) -> só contas
profileRouter.put("/photo", requireAccount, imageBody, async (req, res, next) => {
  try {
    if (!photoLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas trocas de foto. Tente de novo mais tarde." });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(415).json({ error: "Envie a foto em JPEG ou WebP." });
      return;
    }

    const key = await getPhotoStore().save(req.body);
    if (!key) {
      res.status(400).json({ error: "Arquivo inválido. Envie uma imagem JPEG ou WebP de até 64 KB." });
      return;
    }
    await applyAvatar(req, res, photoAvatar(key));
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/banners  -> banners (presets e prêmios), o que já abriu e o próximo marco. Só contas.
profileRouter.get("/banners", requireAccount, (req, res) => {
  const auth = req.auth!;
  const user = getDb().get().users.find((u) => u.id === auth.subjectId);
  if (!user) {
    res.status(404).json({ error: "Conta não encontrada." });
    return;
  }
  const now = Date.now();
  res.json(bannerOverview(getBanner(getDb(), auth, now), user.createdAt, now));
});

// PUT /api/profile/banner  { banner: "d7" | null }  -> escolhe o banner (só se já estiver desbloqueado). Só contas.
profileRouter.put("/banner", requireAccount, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const banner: unknown = req.body?.banner;
    if (banner !== null && !isBannerId(banner)) {
      res.status(400).json({ error: "Banner inválido." });
      return;
    }
    const user = getDb().get().users.find((u) => u.id === auth.subjectId);
    if (!user) {
      res.status(404).json({ error: "Conta não encontrada." });
      return;
    }
    if (banner !== null && !isBannerUnlocked(banner, ageDays(user.createdAt, Date.now()))) {
      res.status(403).json({ error: "Este banner ainda não foi desbloqueado." });
      return;
    }
    await setBanner(getDb(), auth.subjectId, banner);
    await updateLiveProfile(auth.subjectId, getPublicProfile(getDb(), auth));
    res.json({ banner });
  } catch (err) {
    next(err);
  }
});
