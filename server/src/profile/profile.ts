import type { DbStore } from "../storage/database.js";
import { photoKeyOf, type PublicProfile } from "./avatars.js";
import { ageDays, isBannerId, isBannerUnlocked } from "./banners.js";
import type { PhotoStore } from "./photoStore.js";

/** Quem é a pessoa: o que as rotas têm em `req.auth`. */
export interface Subject {
  kind: "user" | "guest";
  subjectId: string;
}

/** O avatar atual da pessoa (conta: na conta; convidado: na sessão). */
export function getAvatar(db: DbStore, who: Subject): string | null {
  const data = db.get();
  if (who.kind === "user") {
    return data.users.find((u) => u.id === who.subjectId)?.avatar ?? null;
  }
  return data.sessions.find((s) => s.subjectId === who.subjectId)?.avatar ?? null;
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

/** O banner escolhido (só contas têm). Se deixou de valer por algum motivo, conta como sem banner. */
export function getBanner(db: DbStore, who: Subject, now = Date.now()): string | null {
  if (who.kind !== "user") return null;
  const user = db.get().users.find((u) => u.id === who.subjectId);
  const banner = user?.banner;
  if (!user || !banner || !isBannerId(banner)) return null;
  return isBannerUnlocked(banner, ageDays(user.createdAt, now)) ? banner : null;
}

/** Avatar e banner juntos: o que vai no token e no metadata da chamada. */
export function getPublicProfile(db: DbStore, who: Subject): PublicProfile {
  return { avatar: getAvatar(db, who), banner: getBanner(db, who) };
}

/** Troca o banner de uma conta. Quem chama já conferiu que o banner existe e está desbloqueado. */
export async function setBanner(db: DbStore, subjectId: string, banner: string | null): Promise<void> {
  await db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (user) user.banner = banner;
  });
}

/** Chaves das fotos que alguma conta está usando. */
export function photoKeysInUse(db: DbStore): Set<string> {
  const keys = new Set<string>();
  for (const user of db.get().users) {
    const key = photoKeyOf(user.avatar);
    if (key) keys.add(key);
  }
  return keys;
}

/** Faxina: apaga arquivos de foto que ninguém usa mais (ao iniciar e de hora em hora). */
export function cleanupPhotos(db: DbStore, photos: PhotoStore): Promise<number> {
  return photos.removeUnused(photoKeysInUse(db), 10 * 60 * 1000);
}
