// A foto de uma constelação: uma ilustração da galeria do universo ("g:<id>") ou uma foto enviada pelo Comandante ("u:<chave>").
// Os ids da galeria precisam bater com client/src/lib/groups/universe.tsx (é lá que cada um é desenhado).

import { isPhotoKey } from "../profile/photoKey.js";

export const UNIVERSE_ICON_IDS = [
  "via-lactea",
  "andromeda",
  "redemoinho",
  "galaxia-anel",
  "buraco-negro",
  "quasar",
  "nebulosa-orion",
  "nebulosa-rosa",
  "nebulosa-verde",
  "supernova",
  "pulsar",
  "sirius",
  "gigante-azul",
  "gigante-vermelha",
  "sol",
  "terra",
  "lua",
  "marte",
  "jupiter",
  "saturno",
  "netuno",
  "cometa",
  "aglomerado",
  "eclipse",
] as const;

const GALLERY = new Set<string>(UNIVERSE_ICON_IDS);

export function isUniverseIconId(value: unknown): value is (typeof UNIVERSE_ICON_IDS)[number] {
  return typeof value === "string" && GALLERY.has(value);
}

export function galleryIcon(id: string): string {
  return `g:${id}`;
}

export function photoIcon(key: string): string {
  return `u:${key}`;
}

/** A chave do arquivo, se o ícone for uma foto enviada. */
export function iconPhotoKey(icon: string | null | undefined): string | null {
  return icon && icon.startsWith("u:") && isPhotoKey(icon.slice(2)) ? icon.slice(2) : null;
}

/** Aceita só um id da galeria vindo do cliente ("g:sol"). Foto ("u:") nunca vem pelo corpo: só o envio de foto cria esse valor. */
export function parseGalleryIcon(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("g:")) return null;
  return isUniverseIconId(value.slice(2)) ? value : null;
}
