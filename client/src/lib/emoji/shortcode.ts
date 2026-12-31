import { EMOJI_CATEGORIES, normalize } from "./data";

/** Autocompletar emoji: ao digitar ":pizza" a caixa do chat sugere 🍕. Puro, sem React. */

export const SHORTCODE_MIN = 2;
export const SHORTCODE_MAX = 20;
export const SHORTCODE_SUGGESTIONS = 6;

const MATCH = new RegExp(`(^|\\s):([\\p{L}\\p{N}_]{${SHORTCODE_MIN},${SHORTCODE_MAX}})$`, "u");

/**
 * O ":palavra" que está logo antes do cursor: o ":" vem no começo do texto ou depois de espaço (então "10:30" e "https://x"
 * não contam) e a palavra tem de 2 a 20 letras ou números. `start` é a posição do ":".
 */
export function shortcodeAt(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = MATCH.exec(before);
  if (!m) return null;
  return { start: before.length - m[2].length - 1, query: m[2] };
}

const ENTRIES = EMOJI_CATEGORIES.flatMap((c) => c.entries);

/**
 * Até `limit` emojis para a palavra. Primeiro os cuja PRIMEIRA palavra de busca começa com o que foi digitado (o nome principal:
 * "coracao" acha ❤️ antes de 😍), depois os que têm qualquer palavra começando assim, depois os que só contêm. Sem acento e sem maiúsculas.
 */
export function suggestEmojis(query: string, limit: number = SHORTCODE_SUGGESTIONS): string[] {
  const q = normalize(query).replace(/_/g, " ").trim();
  if (q.length < SHORTCODE_MIN) return [];
  const tiers: string[][] = [[], [], []];
  for (const entry of ENTRIES) {
    const words = entry.keywords.split(" ");
    if (words[0].startsWith(q)) tiers[0].push(entry.emoji);
    else if (words.some((w) => w.startsWith(q))) tiers[1].push(entry.emoji);
    else if (entry.keywords.includes(q)) tiers[2].push(entry.emoji);
  }
  return [...new Set(tiers.flat())].slice(0, Math.max(0, limit));
}

/** Troca o ":palavra" pelo emoji (com um espaço depois). Devolve o texto novo e onde fica o cursor. */
export function applyShortcode(text: string, caret: number, emoji: string): { text: string; caret: number } | null {
  const at = shortcodeAt(text, caret);
  if (!at) return null;
  const before = text.slice(0, at.start);
  const inserted = `${emoji} `;
  return { text: `${before}${inserted}${text.slice(caret)}`, caret: before.length + inserted.length };
}
