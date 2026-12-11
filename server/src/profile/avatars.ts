// O que é um "avatar": um texto curto que descreve a imagem de uma pessoa.
//   "p:rigel"        -> um dos bonecos de Órion (p de "preset"); "p:campeao" etc. são os avatares de conquista
//   "u:3fa9...(24)"  -> foto enviada pela pessoa (u de "upload"); o número é o nome do arquivo
// Sem avatar = null (o app mostra a inicial do nome).

import { migrateBannerId } from "./banners.js";
import { isBadgeId } from "./badges.js";
import { isFrameId } from "./frames.js";
import { isPhotoKey } from "./photoKey.js";

export { isPhotoKey };

/** Os bonecos: as sete estrelas principais da constelação de Órion e a "Estrela escura" (metade homem, metade mulher). */
export const ORION_IDS = ["betelgeuse", "rigel", "bellatrix", "alnilam", "alnitak", "mintaka", "saiph", "escura", "meissa", "hatysa", "tabit"] as const;
export type OrionId = (typeof ORION_IDS)[number];

export function isOrionId(value: unknown): value is OrionId {
  return typeof value === "string" && (ORION_IDS as readonly string[]).includes(value);
}

/**
 * Os avatares de conquista ("Recompensas"): só quem ganhou a conquista correspondente pode usar (veja profile/avatarRewards.ts).
 * Ficam fora de ORION_IDS de propósito: o cadastro e o convidado só aceitam os bonecos livres.
 */
export const ACHIEVEMENT_AVATAR_IDS = ["campeao", "lenda", "mestre", "comandante", "sombra", "guardiao"] as const;
export type AchievementAvatarId = (typeof ACHIEVEMENT_AVATAR_IDS)[number];

export function isAchievementAvatarId(value: unknown): value is AchievementAvatarId {
  return typeof value === "string" && (ACHIEVEMENT_AVATAR_IDS as readonly string[]).includes(value);
}

/** O id de um avatar de conquista, se o texto ("p:campeao") for um; senão null. */
export function achievementAvatarOf(avatar: string | null | undefined): AchievementAvatarId | null {
  if (!avatar || !avatar.startsWith("p:")) return null;
  const id = avatar.slice(2);
  return isAchievementAvatarId(id) ? id : null;
}

export function presetAvatar(id: OrionId | AchievementAvatarId): string {
  return `p:${id}`;
}

export function photoAvatar(key: string): string {
  return `u:${key}`;
}

/** Confere se um texto é um avatar válido. Nunca confiamos no que veio de fora, nem do metadata de uma sala. */
export function isValidAvatar(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.startsWith("p:")) return isOrionId(value.slice(2)) || isAchievementAvatarId(value.slice(2));
  if (value.startsWith("u:")) return isPhotoKey(value.slice(2));
  return false;
}

/** A chave do arquivo de foto, se o avatar for uma foto. */
export function photoKeyOf(avatar: string | null | undefined): string | null {
  return avatar && avatar.startsWith("u:") && isPhotoKey(avatar.slice(2)) ? avatar.slice(2) : null;
}

/** O que o servidor publica no "metadata" de cada participante do LiveKit (um texto livre): avatar, banner, moldura e selo. */
export interface PublicProfile {
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
}

/** Montamos e lemos como JSON pequeno. Só o servidor escreve isto; ao ler, ainda assim validamos tudo. */
export function profileToMetadata(profile: PublicProfile): string {
  return JSON.stringify({ avatar: profile.avatar, banner: profile.banner, frame: profile.frame, badge: profile.badge });
}

export function profileFromMetadata(metadata: string | undefined | null): PublicProfile {
  const empty: PublicProfile = { avatar: null, banner: null, frame: null, badge: null };
  if (!metadata) return empty;
  try {
    const parsed = JSON.parse(metadata) as { avatar?: unknown; banner?: unknown; frame?: unknown; badge?: unknown } | null;
    return {
      avatar: isValidAvatar(parsed?.avatar) ? parsed.avatar : null,
      // Quem entrou na sala antes de um deploy ainda pode ter um id de banner antigo no metadata: converte.
      banner: migrateBannerId(parsed?.banner),
      frame: isFrameId(parsed?.frame) ? parsed.frame : null,
      badge: isBadgeId(parsed?.badge) ? parsed.badge : null,
    };
  } catch {
    return empty;
  }
}
