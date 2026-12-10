// A chave de uma foto guardada (avatar ou banner): 24 caracteres hexadecimais aleatórios. Fica num arquivo só
// para avatars.ts, banners.ts e photoStore.ts usarem a mesma regra sem importar uns aos outros em círculo.

const PHOTO_KEY = /^[a-f0-9]{24}$/;

export function isPhotoKey(value: unknown): value is string {
  return typeof value === "string" && PHOTO_KEY.test(value);
}
