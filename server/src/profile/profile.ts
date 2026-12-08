import type { DbStore } from "../storage/database.js";
import { photoKeyOf } from "./avatars.js";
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
