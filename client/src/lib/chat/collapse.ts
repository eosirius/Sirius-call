/** Mensagens muito compridas ficam recolhidas no chat, com "Mostrar mais": uma colagem de 2000 letras não empurra a conversa toda para cima. Puro, sem React. */

/** Mais linhas que isso recolhe. */
export const COLLAPSE_LINES = 12;
/** Mais letras que isso recolhe. */
export const COLLAPSE_CHARS = 700;

export function lineCount(body: string): number {
  if (body === "") return 0;
  return body.split(/\r\n|\r|\n/).length;
}

/** O texto é comprido demais para aparecer inteiro de cara? (Exatamente no limite ainda cabe.) */
export function isLongMessage(body: string): boolean {
  return body.length > COLLAPSE_CHARS || lineCount(body) > COLLAPSE_LINES;
}

export function collapseLabel(expanded: boolean): string {
  return expanded ? "Mostrar menos" : "Mostrar mais";
}
