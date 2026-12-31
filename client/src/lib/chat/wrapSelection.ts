/** Atalhos de formatação no campo de mensagem: Ctrl/Cmd+B (negrito), Ctrl/Cmd+I (itálico) e Ctrl/Cmd+Shift+X (riscado). Puro, sem React. */

export type Marker = "**" | "*" | "~~";

export interface KeyInfo {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
}

/** Qual marcador a tecla pede (ou null se não é um desses atalhos). Alt junto cancela (AltGr); durante a composição de acentos nada acontece. */
export function markerForKey(e: KeyInfo): Marker | null {
  if (e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey)) return null;
  const key = e.key.toLowerCase();
  if (key === "b" && !e.shiftKey) return "**";
  if (key === "i" && !e.shiftKey) return "*";
  if (key === "x" && e.shiftKey) return "~~";
  return null;
}

export interface WrapEdit {
  text: string;
  /** Seleção depois da edição. */
  start: number;
  end: number;
}

/** Quantos `ch` seguidos há a partir de `from`, andando para a direita (dir = 1) ou para a esquerda (dir = -1, começando em `from`). */
function run(text: string, from: number, dir: 1 | -1, ch: string): number {
  let n = 0;
  for (let i = from; i >= 0 && i < text.length && text[i] === ch; i += dir) n++;
  return n;
}

/**
 * Essas duas pontas (quantos marcadores seguidos há de cada lado) formam um par que liga `marker`?
 * - `~~` e `**`: duas ou mais de cada lado (então `***x***` tem negrito e também itálico);
 * - `*`: uma quantidade ÍMPAR de cada lado (`*x*` e `***x***` têm itálico; `**x**` é só negrito).
 */
function pairs(left: number, right: number, marker: Marker): boolean {
  if (marker === "*") return left % 2 === 1 && right % 2 === 1;
  return left >= 2 && right >= 2;
}

/**
 * Liga ou desliga a formatação em volta da seleção `[start, end)`:
 * - sem seleção (ou só espaços): põe o par de marcadores e deixa o cursor no meio;
 * - com seleção já marcada (os marcadores estão dentro dela ou logo em volta): tira;
 * - senão: põe, deixando os espaços das pontas FORA (o marcador precisa encostar na letra) e mantendo o texto selecionado.
 */
export function toggleMarker(text: string, rawStart: number, rawEnd: number, marker: Marker): WrapEdit {
  const lo = Math.max(0, Math.min(rawStart, rawEnd, text.length));
  const hi = Math.min(text.length, Math.max(rawStart, rawEnd, 0));
  const selected = text.slice(lo, hi);
  const m = marker.length;

  // Sem nada para marcar: o par vazio, cursor no meio.
  if (selected.trim() === "") {
    return { text: text.slice(0, lo) + marker + marker + text.slice(hi), start: lo + m, end: lo + m };
  }

  // Espaços das pontas ficam de fora.
  const lead = selected.length - selected.trimStart().length;
  const trail = selected.length - selected.trimEnd().length;
  const start = lo + lead;
  const end = hi - trail;
  const inner = text.slice(start, end);

  const ch = marker[0];
  // Já marcado por dentro: a seleção inclui os marcadores.
  const innerLeft = run(inner, 0, 1, ch);
  const innerRight = run(inner, inner.length - 1, -1, ch);
  if (inner.length > innerLeft + innerRight && pairs(innerLeft, innerRight, marker)) {
    const bare = inner.slice(m, inner.length - m);
    return { text: text.slice(0, start) + bare + text.slice(end), start, end: start + bare.length };
  }
  // Já marcado por fora: os marcadores estão logo antes e logo depois da seleção.
  if (pairs(run(text, start - 1, -1, ch), run(text, end, 1, ch), marker)) {
    return { text: text.slice(0, start - m) + inner + text.slice(end + m), start: start - m, end: end - m };
  }
  return { text: text.slice(0, start) + marker + inner + marker + text.slice(end), start: start + m, end: end + m };
}
