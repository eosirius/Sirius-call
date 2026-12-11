import type { DbStore } from "../storage/database.js";
import { achievementAvatarOf, photoKeyOf, type PublicProfile } from "./avatars.js";
import { isAvatarUnlocked } from "./avatarRewards.js";
import { ageDays, bannerPhotoId, isBannerUnlocked, isPhotoBanner, migrateBannerId } from "./banners.js";
import { earnedBadges, earnedRewards } from "./achievements.js";
import { isBadgeId } from "./badges.js";
import { isFrameId, isFrameUnlocked } from "./frames.js";
import { iconPhotoKey } from "../groups/icons.js";
import type { PhotoStore } from "./photoStore.js";

/** Quem é a pessoa: o que as rotas têm em `req.auth`. */
export interface Subject {
  kind: "user" | "guest";
  subjectId: string;
}

/**
 * O avatar atual da pessoa (conta: na conta; convidado: na sessão). Avatar de conquista sem a conquista (ou num
 * convidado) conta como sem avatar: o servidor nunca publica um avatar que a pessoa não tem direito de usar.
 */
export function getAvatar(db: DbStore, who: Subject): string | null {
  const data = db.get();
  if (who.kind === "user") {
    const user = data.users.find((u) => u.id === who.subjectId);
    const avatar = user?.avatar ?? null;
    const reward = achievementAvatarOf(avatar);
    return reward && !isAvatarUnlocked(reward, user) ? null : avatar;
  }
  const avatar = data.sessions.find((s) => s.subjectId === who.subjectId)?.avatar ?? null;
  return achievementAvatarOf(avatar) ? null : avatar;
}

/** Troca o avatar. Devolve o anterior (para quem chama apagar a foto antiga, se havia). */
export async function setAvatar(db: DbStore, who: Subject, avatar: string | null): Promise<string | null> {
  return db.update((data) => {
    if (who.kind === "user") {
      const user = data.users.find((u) => u.id === who.subjectId);
      const previous = user?.avatar ?? null;
      if (user) user.avatar = avatar;
      return previous;
    }
    let previous: string | null = null;
    for (const session of data.sessions) {
      if (session.subjectId !== who.subjectId) continue;
      previous = session.avatar ?? previous;
      session.avatar = avatar;
    }
    return previous;
  });
}

/**
 * O banner escolhido (só contas têm). Ids antigos (removidos na Etapa 5) são convertidos na leitura; o que deixou
 * de valer por qualquer motivo (id desconhecido, prêmio ainda fechado, foto que não é da conta) conta como sem banner.
 */
export function getBanner(db: DbStore, who: Subject, now = Date.now()): string | null {
  if (who.kind !== "user") return null;
  const user = db.get().users.find((u) => u.id === who.subjectId);
  const banner = migrateBannerId(user?.banner);
  if (!user || !banner) return null;
  if (isPhotoBanner(banner)) return user.bannerPhoto && banner === bannerPhotoId(user.bannerPhoto) ? banner : null;
  return isBannerUnlocked(banner, ageDays(user.createdAt, now), earnedRewards(user)) ? banner : null;
}

/** A moldura escolhida (só contas têm). Se ainda não abriu, conta como sem moldura. */
export function getFrame(db: DbStore, who: Subject, now = Date.now()): string | null {
  if (who.kind !== "user") return null;
  const user = db.get().users.find((u) => u.id === who.subjectId);
  const frame = user?.frame;
  if (!user || !isFrameId(frame)) return null;
  return isFrameUnlocked(frame, ageDays(user.createdAt, now), earnedRewards(user)) ? frame : null;
}

/** O selo escolhido (só contas têm). Se a conquista não existe mais ou não foi ganha, conta como sem selo. */
export function getBadge(db: DbStore, who: Subject): string | null {
  if (who.kind !== "user") return null;
  const user = db.get().users.find((u) => u.id === who.subjectId);
  const badge = user?.badge;
  if (!user || !isBadgeId(badge)) return null;
  return earnedBadges(user).has(badge) ? badge : null;
}

/** Avatar, banner, moldura e selo juntos: o que vai no token e no metadata da chamada. */
export function getPublicProfile(db: DbStore, who: Subject): PublicProfile {
  return { avatar: getAvatar(db, who), banner: getBanner(db, who), frame: getFrame(db, who), badge: getBadge(db, who) };
}

/** Troca o banner de uma conta. Quem chama já conferiu que o banner existe e está desbloqueado. */
export async function setBanner(db: DbStore, subjectId: string, banner: string | null): Promise<void> {
  await db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (user) user.banner = banner;
  });
}

/** Guarda a foto própria do banner e já a escolhe. Devolve a chave da foto anterior (para apagar o arquivo). */
export async function setBannerPhoto(db: DbStore, subjectId: string, key: string | null): Promise<string | null> {
  return db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (!user) return null;
    const previous = user.bannerPhoto ?? null;
    user.bannerPhoto = key;
    if (key) user.banner = bannerPhotoId(key);
    else if (isPhotoBanner(user.banner)) user.banner = null;
    return previous;
  });
}

/** O banner por foto da conta (a chave), se houver. */
export function getBannerPhotoKey(db: DbStore, subjectId: string): string | null {
  return db.get().users.find((u) => u.id === subjectId)?.bannerPhoto ?? null;
}

/** Troca o selo de uma conta. Quem chama já conferiu que o selo existe e foi ganho. */
export async function setBadge(db: DbStore, subjectId: string, badge: string | null): Promise<void> {
  await db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (user) user.badge = badge;
  });
}

/** Troca a moldura de uma conta. Quem chama já conferiu que ela existe e está desbloqueada. */
export async function setFrame(db: DbStore, subjectId: string, frame: string | null): Promise<void> {
  await db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (user) user.frame = frame;
  });
}

/** Chaves das fotos que alguma conta está usando. */
export function photoKeysInUse(db: DbStore): Set<string> {
  const keys = new Set<string>();
  for (const user of db.get().users) {
    const key = photoKeyOf(user.avatar);
    if (key) keys.add(key);
    if (user.bannerPhoto) keys.add(user.bannerPhoto);
  }
  // As fotos das constelações também são arquivos deste armazenamento.
  for (const group of db.get().groups) {
    const key = iconPhotoKey(group.icon);
    if (key) keys.add(key);
  }
  return keys;
}

/** Faxina: apaga arquivos de foto que ninguém usa mais (ao iniciar e de hora em hora). */
export function cleanupPhotos(db: DbStore, photos: PhotoStore): Promise<number> {
  return photos.removeUnused(photoKeysInUse(db), 10 * 60 * 1000);
}
