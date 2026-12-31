// Figurinhas recentes: as últimas figurinhas LIVRES que você mandou, para achar de novo sem rolar o pacote inteiro.
// Só neste navegador (como os emojis recentes). As raras não entram: elas já têm a própria aba e dependem de conquista.
// `isFree` diz se um id ainda é uma figurinha livre atual (vem do catálogo; aqui fica injetado para a regra ser pura).

export const RECENT_STICKERS_KEY = "discord-lite:sticker-recent";
export const RECENT_STICKERS_MAX = 12;

/** Lê o que estava guardado: só textos, sem repetir, só ids válidos, no máximo `RECENT_STICKERS_MAX`. */
export function cleanRecentStickers(raw: unknown, isFree: (id: string) => boolean): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || out.includes(item) || !isFree(item)) continue;
    out.push(item);
    if (out.length >= RECENT_STICKERS_MAX) break;
  }
  return out;
}

/** A lista depois de mandar `id`: ele vai para o começo (sem repetir); id inválido não muda nada. */
export function withRecentSticker(list: readonly string[], id: string, isFree: (id: string) => boolean): string[] {
  if (!isFree(id)) return [...list];
  return [id, ...list.filter((x) => x !== id)].slice(0, RECENT_STICKERS_MAX);
}

export function loadRecentStickers(isFree: (id: string) => boolean): string[] {
  try {
    return cleanRecentStickers(JSON.parse(window.localStorage.getItem(RECENT_STICKERS_KEY) ?? "[]"), isFree);
  } catch {
    return [];
  }
}

export function rememberSticker(id: string, isFree: (id: string) => boolean): string[] {
  const next = withRecentSticker(loadRecentStickers(isFree), id, isFree);
  try {
    window.localStorage.setItem(RECENT_STICKERS_KEY, JSON.stringify(next));
  } catch {
    // Só uma comodidade: sem armazenamento, os recentes não ficam guardados.
  }
  return next;
}
