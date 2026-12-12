import { linkify } from "./linkify";

// O texto de uma mensagem em pedaços: blocos de código (```), código no meio da frase (`x`), @menções, links e texto comum.
// Nunca vira HTML: quem desenha usa só texto e elementos do React.

export type RichPart =
  | { kind: "block"; code: string; lang: string }
  | { kind: "code"; text: string }
  | { kind: "mention"; text: string; id: string }
  | { kind: "link"; text: string; href: string }
  | { kind: "text"; text: string };

const FENCE = /```([\w+#.-]{0,20})[ \t]*\r?\n?([\s\S]*?)```/g;
const INLINE = /`([^`\n]{1,200})`/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Texto comum: separa links e @menções (só as de `mentions`, que o servidor já conferiu). */
function plain(text: string, mentions: { id: string; name: string }[]): RichPart[] {
  const parts: RichPart[] = [];
  const names = mentions.map((m) => m.name).sort((a, b) => b.length - a.length);
  const mention =
    names.length > 0 && text.includes("@")
      ? new RegExp(`(?<![\\p{L}\\p{N}_@])@(${names.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}_])`, "giu")
      : null;
  for (const piece of linkify(text)) {
    if (piece.kind === "link") {
      parts.push(piece);
      continue;
    }
    if (!mention) {
      parts.push(piece);
      continue;
    }
    let last = 0;
    mention.lastIndex = 0;
    for (const match of piece.text.matchAll(mention)) {
      const start = match.index ?? 0;
      const who = mentions.find((m) => m.name.toLowerCase() === match[1].toLowerCase());
      if (!who) continue;
      if (start > last) parts.push({ kind: "text", text: piece.text.slice(last, start) });
      parts.push({ kind: "mention", text: match[0], id: who.id });
      last = start + match[0].length;
    }
    if (last < piece.text.length) parts.push({ kind: "text", text: piece.text.slice(last) });
  }
  return parts;
}

/** Texto fora dos blocos: separa o código de uma linha e o resto. */
function inline(text: string, mentions: { id: string; name: string }[]): RichPart[] {
  const parts: RichPart[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(...plain(text.slice(last, start), mentions));
    parts.push({ kind: "code", text: match[1] });
    last = start + match[0].length;
  }
  if (last < text.length) parts.push(...plain(text.slice(last), mentions));
  return parts;
}

export function richParts(text: string, mentions: { id: string; name: string }[] = []): RichPart[] {
  const parts: RichPart[] = [];
  let last = 0;
  // A quebra de linha colada no bloco (antes de abrir e depois de fechar) não vira linha em branco.
  const around = (chunk: string, hasBlockBefore: boolean, hasBlockAfter: boolean) => {
    let out = chunk;
    if (hasBlockBefore) out = out.replace(/^\r?\n/, "");
    if (hasBlockAfter) out = out.replace(/\r?\n$/, "");
    return out;
  };
  for (const match of text.matchAll(FENCE)) {
    const start = match.index ?? 0;
    const code = match[2].replace(/\s+$/, "");
    if (code.length === 0) continue; // ``` ``` vazio: fica como texto
    const before = around(text.slice(last, start), parts.length > 0, true);
    if (before) parts.push(...inline(before, mentions));
    parts.push({ kind: "block", code, lang: match[1] ?? "" });
    last = start + match[0].length;
  }
  const rest = around(text.slice(last), parts.length > 0, false);
  if (rest) parts.push(...inline(rest, mentions));
  return parts;
}
