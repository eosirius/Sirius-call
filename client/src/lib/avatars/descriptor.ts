import { isPresetId, type PresetId } from "./presets";

// O servidor descreve cada avatar com um texto curto (veja server/src/profile/avatars.ts):
//   "p:rigel" = boneco de Órion (ou "p:campeao" etc., os de conquista);  "u:<24 letras e números>" = foto enviada;  null = sem avatar.

export type ParsedAvatar = { kind: "preset"; id: PresetId } | { kind: "photo"; key: string } | null;

const PHOTO_KEY = /^[a-f0-9]{24}$/;

export function parseAvatar(value: string | null | undefined): ParsedAvatar {
  if (!value) return null;
  if (value.startsWith("p:")) {
    const id = value.slice(2);
    return isPresetId(id) ? { kind: "preset", id } : null;
  }
  if (value.startsWith("u:")) {
    const key = value.slice(2);
    return PHOTO_KEY.test(key) ? { kind: "photo", key } : null;
  }
  return null;
}

/** O LiveKit entrega o avatar de cada participante no "metadata" (um JSON pequeno que só o servidor define). */
export function avatarFromMetadata(metadata: string | undefined | null): string | null {
  if (!metadata) return null;
  try {
    const parsed: unknown = JSON.parse(metadata);
    const avatar = (parsed as { avatar?: unknown } | null)?.avatar;
    return typeof avatar === "string" && parseAvatar(avatar) ? avatar : null;
  } catch {
    return null;
  }
}
