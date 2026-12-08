// O que é um "avatar": um texto curto que descreve a imagem de uma pessoa.
//   "p:rigel"        -> um dos bonecos de Órion (p de "preset")
//   "u:3fa9...(24)"  -> foto enviada pela pessoa (u de "upload"); o número é o nome do arquivo
// Sem avatar = null (o app mostra a inicial do nome).

import { isBannerId } from "./banners.js";

/** Os sete bonecos, um para cada estrela principal da constelação de Órion. */
export const ORION_IDS = ["betelgeuse", "rigel", "bellatrix", "alnilam", "alnitak", "mintaka", "saiph"] as const;
export type OrionId = (typeof ORION_IDS)[number];

const PHOTO_KEY = /^[a-f0-9]{24}$/;

export function isOrionId(value: unknown): value is OrionId {
  return typeof value === "string" && (ORION_IDS as readonly string[]).includes(value);
}

export function presetAvatar(id: OrionId): string {
  return `p:${id}`;
}

export function photoAvatar(key: string): string {
  return `u:${key}`;
}

export function isPhotoKey(value: unknown): value is string {
  return typeof value === "string" && PHOTO_KEY.test(value);
}

/** Confere se um texto é um avatar válido. Nunca confiamos no que veio de fora, nem do metadata de uma sala. */
export function isValidAvatar(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.startsWith("p:")) return isOrionId(value.slice(2));
  if (value.startsWith("u:")) return isPhotoKey(value.slice(2));
  return false;
}

/** A chave do arquivo de foto, se o avatar for uma foto. */
export function photoKeyOf(avatar: string | null | undefined): string | null {
  return avatar && avatar.startsWith("u:") && isPhotoKey(avatar.slice(2)) ? avatar.slice(2) : null;
}

/** O que o servidor publica no "metadata" de cada participante do LiveKit (um texto livre): avatar e banner. */
export interface PublicProfile {
  avatar: string | null;
  banner: string | null;
}

/** Montamos e lemos como JSON pequeno. Só o servidor escreve isto; ao ler, ainda assim validamos tudo. */
export function profileToMetadata(profile: PublicProfile): string {
  return JSON.stringify({ avatar: profile.avatar, banner: profile.banner });
}

export function profileFromMetadata(metadata: string | undefined | null): PublicProfile {
  const empty: PublicProfile = { avatar: null, banner: null };
  if (!metadata) return empty;
  try {
    const parsed = JSON.parse(metadata) as { avatar?: unknown; banner?: unknown } | null;
    return {
      avatar: isValidAvatar(parsed?.avatar) ? parsed.avatar : null,
      banner: isBannerId(parsed?.banner) ? parsed.banner : null,
    };
  } catch {
    return empty;
  }
}
