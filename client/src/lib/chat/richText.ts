import { linkify } from "./linkify";

// O texto de uma mensagem em pedaços: blocos de código (```), código no meio da frase (`x`), @menções, links e texto comum.
// Nunca vira HTML: quem desenha usa só texto e elementos do React.

/** Formatação do texto: **negrito**, *itálico* ou _itálico_, ~~riscado~~ e ||spoiler|| (pode combinar: ***negrito e itálico***). */
export type TextStyle = "bold" | "italic" | "strike" | "spoiler";

export type RichPart =
  | { kind: "block"; code: string; lang: string }
  | { kind: "code"; text: string }
  | { kind: "mention"; text: string; id: string }
  | { kind: "link"; text: string; href: string }
  /** Citação: linhas seguidas que começam com "> ". Dentro dela os pedaços são os de sempre (sem citação dentro de citação). */
  | { kind: "quote"; parts: RichPart[] }
  /** `styles` só existe quando o pedaço tem formatação. */
  | { kind: "text"; text: string; styles?: TextStyle[] };

const FENCE = /```([\w+#.-]{0,20})[ \t]*\r?\n?([\s\S]*?)```/g;
const INLINE = /`([^`\n]{1,200})`/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Marcadores de formatação, do que vence primeiro ao que vence por último quando começam no mesmo lugar. O texto de dentro
// precisa começar e terminar sem espaço (por isso "2 * 3 * 4" continua sendo uma conta, e não itálico) e `\` na frente
// desliga o marcador. Itálico com `_` só vale nas bordas de palavra (snake_case_nome fica como está).
const EMPHASIS: { styles: TextStyle[]; pattern: RegExp }[] = [
  { styles: ["spoiler"], pattern: /(?<!\\)\|\|(?=\S)(.+?)(?<=\S)\|\|/u },
  { styles: ["bold", "italic"], pattern: /(?<!\\)\*\*\*(?=[^\s*])(.+?)(?<=[^\s*])\*\*\*/u },
  { styles: ["bold"], pattern: /(?<!\\)\*\*(?=[^\s*])(.+?)(?<=[^\s*])\*\*/u },
  { styles: ["strike"], pattern: /(?<!\\)~~(?=\S)(.+?)(?<=\S)~~/u },
  { styles: ["italic"], pattern: /(?<![\\*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?!\*)/u },
  { styles: ["italic"], pattern: /(?<![\p{L}\p{N}_\\])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\p{L}\p{N}_])/u },
];
/** Textos maiores que isto (não existe no chat, que corta em 2000) ficam sem formatação, para a conta nunca pesar. */
const EMPHASIS_MAX_CHARS = 4000;
const EMPHASIS_MAX_DEPTH = 4;

/** O `\*` vira `*` (a barra só some na frente de um marcador ou de outra barra). */
function unescape(text: string): string {
  return text.replace(/\\([*_~|\\])/gu, "$1");
}

/** Separa a formatação de um texto comum. Texto sem marcador sai como um pedaço só. `depth` conta só o aninhamento (um marcador dentro de outro). */
export function emphasize(text: string, styles: TextStyle[] = [], depth = 0): Extract<RichPart, { kind: "text" }>[] {
  const make = (value: string, on: TextStyle[]): Extract<RichPart, { kind: "text" }> => (on.length > 0 ? { kind: "text", text: value, styles: on } : { kind: "text", text: value });
  if (text.length > EMPHASIS_MAX_CHARS || depth >= EMPHASIS_MAX_DEPTH) return text ? [make(unescape(text), styles)] : [];
  const out: Extract<RichPart, { kind: "text" }>[] = [];
  let remaining = text;
  while (remaining !== "") {
    // O marcador que aparece primeiro; se dois começam juntos, vale o da lista que vem antes.
    let best: { index: number; length: number; inner: string; styles: TextStyle[] } | null = null;
    if (/[*_~|]/.test(remaining)) {
      for (const rule of EMPHASIS) {
        const m = rule.pattern.exec(remaining);
        if (m && (best === null || m.index < best.index)) best = { index: m.index, length: m[0].length, inner: m[1], styles: rule.styles };
      }
    }
    if (!best) {
      out.push(make(unescape(remaining), styles));
      break;
    }
    // Antes do primeiro marcador não há outro que feche: é texto comum.
    if (best.index > 0) out.push(make(unescape(remaining.slice(0, best.index)), styles));
    out.push(...emphasize(best.inner, [...styles, ...best.styles.filter((x) => !styles.includes(x))], depth + 1));
    remaining = remaining.slice(best.index + best.length);
  }
  return out;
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
      parts.push(...emphasize(piece.text));
      continue;
    }
    let last = 0;
    mention.lastIndex = 0;
    for (const match of piece.text.matchAll(mention)) {
      const start = match.index ?? 0;
      const who = mentions.find((m) => m.name.toLowerCase() === match[1].toLowerCase());
      if (!who) continue;
      if (start > last) parts.push(...emphasize(piece.text.slice(last, start)));
      parts.push({ kind: "mention", text: match[0], id: who.id });
      last = start + match[0].length;
    }
    if (last < piece.text.length) parts.push(...emphasize(piece.text.slice(last)));
  }
  return parts;
}

/** Máximo de linhas de uma citação (mais que isto começa outra citação logo em seguida). */
const QUOTE_MAX_LINES = 40;
const QUOTE_LINE = /^> (?=.*\S)(.*)$/u;

/**
 * Texto fora dos blocos de código: as linhas que começam com "> " (e algo depois) viram citação; as linhas seguidas
 * formam uma citação só. A quebra de linha ao lado da citação não vira linha em branco. Sem "> " no começo da linha
 * (`a > b`, `>x`) nada muda.
 */
function withQuotes(text: string, mentions: { id: string; name: string }[]): RichPart[] {
  if (!text.includes(">")) return inline(text, mentions);
  const lines = text.split("\n");
  const parts: RichPart[] = [];
  let normal: string[] = [];
  let quoted: string[] = [];
  const flushNormal = () => {
    if (normal.length === 0) return;
    const chunk = normal.join("\n");
    if (chunk !== "") parts.push(...inline(chunk, mentions));
    normal = [];
  };
  const flushQuote = () => {
    if (quoted.length === 0) return;
    parts.push({ kind: "quote", parts: inline(quoted.join("\n"), mentions) });
    quoted = [];
  };
  for (const line of lines) {
    if (quoted.length >= QUOTE_MAX_LINES) flushQuote();
    const m = QUOTE_LINE.exec(line.replace(/\r$/, ""));
    if (m) {
      flushNormal();
      quoted.push(m[1]);
    } else {
      flushQuote();
      normal.push(line);
    }
  }
  flushQuote();
  flushNormal();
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
    if (before) parts.push(...withQuotes(before, mentions));
    parts.push({ kind: "block", code, lang: match[1] ?? "" });
    last = start + match[0].length;
  }
  const rest = around(text.slice(last), parts.length > 0, false);
  if (rest) parts.push(...withQuotes(rest, mentions));
  return parts;
}
