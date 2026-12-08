export type TextPart = { kind: "text"; text: string } | { kind: "link"; text: string; href: string };

const URL_PATTERN = /https?:\/\/[^\s<>"']+/gi;
// Pontuação que costuma vir colada no fim de um link numa frase: "veja https://x.com/a)." -> sem ")."
const TRAILING = /[.,;:!?)\]}]+$/;

/** Separa um texto em pedaços comuns e links http/https. Nunca interpreta HTML: o resultado é só texto e endereços. */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    let url = match[0];
    const trailing = TRAILING.exec(url)?.[0] ?? "";
    // Parêntese que fecha só entra no link se houver um que abre dentro dele (ex.: wikipedia.org/wiki/A_(B)).
    let cut = trailing;
    if (trailing.startsWith(")") && url.includes("(")) cut = trailing.slice(1);
    url = url.slice(0, url.length - cut.length);
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    } catch {
      continue;
    }
    if (start > last) parts.push({ kind: "text", text: text.slice(last, start) });
    parts.push({ kind: "link", text: url, href: url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ kind: "text", text: text.slice(last) });
  return parts;
}
