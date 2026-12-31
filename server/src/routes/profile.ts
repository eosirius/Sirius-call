import express, { Router, type NextFunction, type Request, type Response } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { isAchievementAvatarId, isOrionId, photoAvatar, photoKeyOf, presetAvatar } from "../profile/avatars.js";
import { avatarRewardOverview, isAvatarUnlocked, missingAchievement } from "../profile/avatarRewards.js";
import { BANNER_PHOTO_MAX_BYTES, getPhotoStore, PHOTO_MAX_BYTES } from "../profile/photoStore.js";
import { ageDays, bannerOverview, isBannerId, isBannerUnlocked, isPhotoBanner, bannerPhotoId } from "../profile/banners.js";
import { currentStreak } from "../profile/activity.js";
import { achievementOverview, earnedBadges, earnedRewards, knownAchievementIds } from "../profile/achievements.js";
import { BADGE_IDS, isBadgeId } from "../profile/badges.js";
import { soundOverview } from "../profile/soundRewards.js";
import { frameOverview, isFrameId, isFrameUnlocked } from "../profile/frames.js";
import {
  getBanner,
  getBadge,
  getBannerPhotoKey,
  getFrame,
  getPublicProfile,
  setAvatar,
  setBanner,
  setBadge,
  setBannerPhoto,
  setFrame,
} from "../profile/profile.js";
import { BIO_MAX, getBio, parseBio, setBio } from "../profile/bio.js";
import { birthdayOf, parseBirthday, setBirthday } from "../profile/birthday.js";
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

// PUT /api/profile/avatar  { preset: "rigel" | "campeao" }   -> escolhe um boneco (conta ou convidado).
// Os de conquista ("campeao"...) só valem para contas que já ganharam a conquista correspondente.
profileRouter.put("/avatar", async (req, res, next) => {
  try {
    const preset: unknown = req.body?.preset;
    if (isAchievementAvatarId(preset)) {
      const auth = req.auth!;
      const user = auth.kind === "user" ? getDb().get().users.find((u) => u.id === auth.subjectId) : undefined;
      if (!user) {
        res.status(403).json({ error: "Este avatar é recompensa de conquista: crie uma conta para desbloquear." });
        return;
      }
      if (!isAvatarUnlocked(preset, user)) {
        res.status(403).json({ error: `Este avatar ainda não foi desbloqueado. Falta a conquista "${missingAchievement(preset, user)}".` });
        return;
      }
      await applyAvatar(req, res, presetAvatar(preset));
      return;
    }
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

const readAvatarImage = express.raw({ type: ["image/jpeg", "image/webp"], limit: PHOTO_MAX_BYTES });
const readBannerImage = express.raw({ type: ["image/jpeg", "image/webp"], limit: BANNER_PHOTO_MAX_BYTES });

/** Lê o corpo como bytes; se for grande demais ou de outro tipo, responde com uma mensagem clara. */
function imageBodyWith(reader: typeof readAvatarImage) {
  return (req: Request, res: Response, next: NextFunction): void => {
    reader(req, res, (err?: unknown) => {
      if (err) {
        const tooLarge = (err as { status?: number }).status === 413;
        res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? "Foto grande demais." : "Não foi possível ler a foto." });
        return;
      }
      next();
    });
  };
}
const imageBody = imageBodyWith(readAvatarImage);
const bannerImageBody = imageBodyWith(readBannerImage);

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

    const key = await getPhotoStore().save(req.body, "avatar");
    if (!key) {
      res.status(400).json({ error: "Arquivo inválido. Envie uma imagem JPEG ou WebP de até 64 KB." });
      return;
    }
    await applyAvatar(req, res, photoAvatar(key));
  } catch (err) {
    next(err);
  }
});

/** Quem chama já passou por requireAccount; devolve a conta ou responde 404. */
function accountOf(req: Request, res: Response) {
  const user = getDb().get().users.find((u) => u.id === req.auth!.subjectId);
  if (!user) res.status(404).json({ error: "Conta não encontrada." });
  return user ?? null;
}

// GET /api/profile/banners  -> banners (presets e prêmios), o que já abriu e o próximo marco. Só contas.
profileRouter.get("/banners", requireAccount, (req, res) => {
  const auth = req.auth!;
  const user = accountOf(req, res);
  if (!user) return;
  const now = Date.now();
  res.json(bannerOverview(getBanner(getDb(), auth, now), user.createdAt, now, getBannerPhotoKey(getDb(), auth.subjectId), earnedRewards(user)));
});

// GET /api/profile/frames  -> molduras, o que já abriu e a próxima. Só contas.
profileRouter.get("/frames", requireAccount, (req, res) => {
  const auth = req.auth!;
  const user = accountOf(req, res);
  if (!user) return;
  const now = Date.now();
  res.json(frameOverview(getFrame(getDb(), auth, now), user.createdAt, now, earnedRewards(user)));
});

// GET /api/profile/collection  -> tudo da aba Coleção de uma vez: banners, molduras, selos, conquistas e avatares de conquista. Só contas.
profileRouter.get("/collection", requireAccount, (req, res) => {
  const auth = req.auth!;
  const user = accountOf(req, res);
  if (!user) return;
  const now = Date.now();
  const earned = earnedRewards(user);
  const ownedBadges = earnedBadges(user);
  res.json({
    now,
    createdAt: user.createdAt,
    ageDays: ageDays(user.createdAt, now),
    banners: bannerOverview(getBanner(getDb(), auth, now), user.createdAt, now, getBannerPhotoKey(getDb(), auth.subjectId), earned),
    frames: frameOverview(getFrame(getDb(), auth, now), user.createdAt, now, earned),
    badges: { badge: getBadge(getDb(), auth), items: BADGE_IDS.map((id) => ({ id, unlocked: ownedBadges.has(id) })) },
    achievements: achievementOverview(user, now),
    unseenAchievements: knownAchievementIds(user.achievementsUnseen),
    avatars: avatarRewardOverview(user),
    sounds: soundOverview(user),
    stats: {
      callSeconds: user.stats?.callSeconds ?? 0,
      streamSeconds: user.stats?.streamSeconds ?? 0,
      watchSeconds: user.stats?.watchSeconds ?? 0,
      messages: user.stats?.messages ?? 0,
      activeDays: user.stats?.activeDays ?? 0,
      streak: currentStreak(user.stats, now),
      bestStreak: Math.max(user.stats?.bestStreak ?? 0, currentStreak(user.stats, now)),
    },
  });
});

// GET /api/profile/sounds  -> os sons do soundboard que se ganham por conquista: cada um, se já abriu e o que falta. Convidado não ganha
// conquistas: recebe todos trancados (a bandeja da chamada mostra os sons básicos e os trancados igual para todo mundo).
profileRouter.get("/sounds", (req, res) => {
  const user = getDb().get().users.find((u) => u.id === req.auth!.subjectId);
  res.json({ sounds: soundOverview(user ?? null), guest: !user });
});

// GET /api/profile/achievements/unseen  -> { ids } conquistas ganhas que a pessoa ainda não viu na Coleção (selo "Novo"). Só contas.
profileRouter.get("/achievements/unseen", requireAccount, (req, res) => {
  const user = accountOf(req, res);
  if (!user) return;
  res.json({ ids: knownAchievementIds(user.achievementsUnseen) });
});

// POST /api/profile/achievements/seen  { ids?: string[] }  -> marca como vistas (sem `ids` = todas). Só contas.
profileRouter.post("/achievements/seen", requireAccount, async (req, res, next) => {
  try {
    const user = accountOf(req, res);
    if (!user) return;
    const raw: unknown = (req.body as { ids?: unknown } | undefined)?.ids;
    if (raw !== undefined && (!Array.isArray(raw) || raw.length > 100 || raw.some((x) => typeof x !== "string"))) {
      return void res.status(400).json({ error: "Lista de conquistas inválida." });
    }
    const only = raw === undefined ? null : new Set(raw as string[]);
    const left = await getDb().update((data) => {
      const found = data.users.find((u) => u.id === user.id);
      if (!found) return [] as string[];
      const keep = only ? (found.achievementsUnseen ?? []).filter((id) => !only.has(id)) : [];
      if (keep.length > 0) found.achievementsUnseen = keep;
      else delete found.achievementsUnseen;
      return keep;
    });
    res.json({ ids: knownAchievementIds(left) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/profile/banner  { banner: "d7" | "m3" | "u:<chave>" | null }  -> escolhe o banner (só se já estiver desbloqueado). Só contas.
profileRouter.put("/banner", requireAccount, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const banner: unknown = req.body?.banner;
    if (banner !== null && !isBannerId(banner)) {
      res.status(400).json({ error: "Banner inválido." });
      return;
    }
    const user = accountOf(req, res);
    if (!user) return;
    if (banner !== null) {
      // A foto só vale se for a da própria conta: ninguém usa a foto de outra pessoa.
      const allowed = isPhotoBanner(banner)
        ? !!user.bannerPhoto && banner === bannerPhotoId(user.bannerPhoto)
        : isBannerUnlocked(banner, ageDays(user.createdAt, Date.now()), earnedRewards(user));
      if (!allowed) {
        res.status(403).json({ error: "Este banner ainda não foi desbloqueado." });
        return;
      }
    }
    await setBanner(getDb(), auth.subjectId, banner);
    await updateLiveProfile(auth.subjectId, getPublicProfile(getDb(), auth));
    res.json({ banner });
  } catch (err) {
    next(err);
  }
});

// PUT /api/profile/banner-photo  (corpo = imagem JPEG/WebP já recortada em 3,2:1 e reduzida pelo app) -> guarda e já usa. Só contas.
profileRouter.put("/banner-photo", requireAccount, bannerImageBody, async (req, res, next) => {
  try {
    const auth = req.auth!;
    if (!photoLimiter.consume(auth.subjectId)) {
      res.status(429).json({ error: "Muitas trocas de foto. Tente de novo mais tarde." });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(415).json({ error: "Envie a foto em JPEG ou WebP." });
      return;
    }
    const key = await getPhotoStore().save(req.body, "banner");
    if (!key) {
      res.status(400).json({ error: "Arquivo inválido. Envie uma imagem JPEG ou WebP de até 160 KB." });
      return;
    }
    const previous = await setBannerPhoto(getDb(), auth.subjectId, key);
    if (previous && previous !== key) await getPhotoStore().remove(previous);
    await updateLiveProfile(auth.subjectId, getPublicProfile(getDb(), auth));
    res.json({ banner: bannerPhotoId(key), photoKey: key });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/profile/banner-photo  -> apaga a foto do banner (se estava em uso, fica sem banner). Só contas.
profileRouter.delete("/banner-photo", requireAccount, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const previous = await setBannerPhoto(getDb(), auth.subjectId, null);
    if (previous) await getPhotoStore().remove(previous);
    await updateLiveProfile(auth.subjectId, getPublicProfile(getDb(), auth));
    res.json({ banner: getBanner(getDb(), auth) });
  } catch (err) {
    next(err);
  }
});

// PUT /api/profile/frame  { frame: "fm3" | null }  -> escolhe a moldura (só se já estiver desbloqueada). Só contas.
profileRouter.put("/frame", requireAccount, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const frame: unknown = req.body?.frame;
    if (frame !== null && !isFrameId(frame)) {
      res.status(400).json({ error: "Moldura inválida." });
      return;
    }
    const user = accountOf(req, res);
    if (!user) return;
    if (frame !== null && !isFrameUnlocked(frame, ageDays(user.createdAt, Date.now()), earnedRewards(user))) {
      res.status(403).json({ error: "Esta moldura ainda não foi desbloqueada." });
      return;
    }
    await setFrame(getDb(), auth.subjectId, frame);
    await updateLiveProfile(auth.subjectId, getPublicProfile(getDb(), auth));
    res.json({ frame });
  } catch (err) {
    next(err);
  }
});

// PUT /api/profile/badge  { badge: "bg_voz" | null }  -> escolhe o selo (só se já foi ganho por conquista). Só contas.
// GET /api/profile/bio -> { bio, max }   PUT /api/profile/bio { bio: texto | null } -> { bio }   "Sobre mim" (só contas; 20 trocas por minuto).
const bioLimiter = createRateLimiter({ max: 20, windowMs: 60 * 1000 });
profileRouter.get("/bio", requireAccount, (req, res) => {
  res.json({ bio: getBio(getDb(), req.auth!.subjectId), max: BIO_MAX });
});
profileRouter.put("/bio", requireAccount, async (req, res, next) => {
  try {
    const parsed = parseBio(req.body?.bio);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    if (!bioLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas trocas seguidas. Espere um minuto." });
      return;
    }
    if (!(await setBio(getDb(), req.auth!.subjectId, parsed.bio))) {
      res.status(404).json({ error: "Conta não encontrada." });
      return;
    }
    res.json({ bio: parsed.bio });
  } catch (err) {
    next(err);
  }
});

// GET /api/profile/birthday -> { birthday: {day, month} | null }   PUT { birthday: {day, month} | null } -> { birthday }
// Só dia e mês, nunca o ano (só contas; 20 trocas por minuto).
const birthdayLimiter = createRateLimiter({ max: 20, windowMs: 60 * 1000 });
profileRouter.get("/birthday", requireAccount, (req, res) => {
  res.json({ birthday: birthdayOf(getDb(), req.auth!.subjectId) });
});
profileRouter.put("/birthday", requireAccount, async (req, res, next) => {
  try {
    const parsed = parseBirthday(req.body?.birthday);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    if (!birthdayLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas trocas seguidas. Espere um minuto." });
      return;
    }
    if (!(await setBirthday(getDb(), req.auth!.subjectId, parsed.birthday))) {
      res.status(404).json({ error: "Conta não encontrada." });
      return;
    }
    res.json({ birthday: parsed.birthday });
  } catch (err) {
    next(err);
  }
});

profileRouter.put("/badge", requireAccount, async (req, res, next) => {
  try {
    const auth = req.auth!;
    const badge: unknown = req.body?.badge;
    if (badge !== null && !isBadgeId(badge)) {
      res.status(400).json({ error: "Selo inválido." });
      return;
    }
    const user = accountOf(req, res);
    if (!user) return;
    if (badge !== null && !earnedBadges(user).has(badge)) {
      res.status(403).json({ error: "Este selo ainda não foi conquistado." });
      return;
    }
    await setBadge(getDb(), auth.subjectId, badge);
    await updateLiveProfile(auth.subjectId, getPublicProfile(getDb(), auth));
    res.json({ badge });
  } catch (err) {
    next(err);
  }
});
