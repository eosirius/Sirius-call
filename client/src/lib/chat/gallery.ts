/** Galeria de fotos do canal: ← e → na foto ampliada passam para a foto anterior ou a próxima do chat. Puro, sem React. */

export interface GalleryPhoto {
  key: string;
  size: number;
  authorName: string;
  createdAt: number;
}

interface MessageLike {
  authorName: string;
  createdAt: number;
  attachment?: { key: string; kind: string; size: number } | null;
}

/** As fotos (não os vídeos) das mensagens carregadas, da mais antiga para a mais nova (a ordem da tela). */
export function galleryOf(messages: readonly MessageLike[]): GalleryPhoto[] {
  const out: GalleryPhoto[] = [];
  for (const m of messages) {
    if (m.attachment && m.attachment.kind === "image") out.push({ key: m.attachment.key, size: m.attachment.size, authorName: m.authorName, createdAt: m.createdAt });
  }
  return out;
}

/** A posição da foto na galeria (-1 se não está). */
export function photoIndex(photos: readonly GalleryPhoto[], key: string): number {
  return photos.findIndex((p) => p.key === key);
}

/** A foto vizinha (`step` -1 = a anterior, +1 = a próxima). Não dá a volta: nas pontas devolve null. */
export function neighborPhoto(photos: readonly GalleryPhoto[], key: string, step: -1 | 1): GalleryPhoto | null {
  const at = photoIndex(photos, key);
  if (at < 0) return null;
  return photos[at + step] ?? null;
}

/** "3 de 12", ou null quando só há esta foto (ou ela não está na lista). */
export function photoPosition(photos: readonly GalleryPhoto[], key: string): string | null {
  const at = photoIndex(photos, key);
  if (at < 0 || photos.length < 2) return null;
  return `${at + 1} de ${photos.length}`;
}

/** Se a tecla é ← ou → (sem Ctrl/Alt/Cmd), devolve o passo; senão null. */
export function galleryStep(e: { key: string; ctrlKey: boolean; altKey: boolean; metaKey: boolean; shiftKey: boolean }): -1 | 1 | null {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return null;
  if (e.key === "ArrowLeft") return -1;
  if (e.key === "ArrowRight") return 1;
  return null;
}
