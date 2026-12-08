// O que é um "avatar": um texto curto que descreve a imagem de uma pessoa.
//   "p:rigel"        -> um dos bonecos de Órion (p de "preset")
//   "u:3fa9...(24)"  -> foto enviada pela pessoa (u de "upload"); o número é o nome do arquivo
// Sem avatar = null (o app mostra a inicial do nome).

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

/** O LiveKit guarda o avatar no "metadata" do participante (um texto livre). Montamos e lemos como JSON pequeno. */
export function avatarToMetadata(avatar: string | null): string {
  return JSON.stringify({ avatar });
}

export function avatarFromMetadata(metadata: string | undefined | null): string | null {
  if (!metadata) return null;
  try {
    const parsed: unknown = JSON.parse(metadata);
    const avatar = (parsed as { avatar?: unknown } | null)?.avatar;
    return isValidAvatar(avatar) ? avatar : null;
  } catch {
    return null;
  }
}
