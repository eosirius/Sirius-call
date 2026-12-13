// Texto "dobrado" para a busca: minúsculas e sem acentos, para "açao" achar "Ação". Serve ao arquivo de mensagens, ao Postgres e aos nomes.

/** Letras acentuadas que o Postgres `translate` troca (a mesma conta que `foldText` faz com NFD), na mesma ordem. */
export const PG_FROM = "áàâãäéèêëíìîïóòôõöúùûüçñ";
export const PG_TO = "aaaaaeeeeiiiiooooouuuucn";

export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}

/** Escapa `%`, `_` e `\` para usar o texto dentro de um LIKE. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, "\\$&");
}

/** O que a pessoa digitou, limpo: sem espaços repetidos, no máximo 64 caracteres. null se ficou curto demais (menos de 2). */
export function parseQuery(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.replace(/\s+/g, " ").trim().slice(0, 64);
  return clean.length >= 2 ? clean : null;
}

/** Um trecho do texto em volta da primeira ocorrência de `needle` (já dobrado), com reticências quando corta. */
export function snippetAround(body: string, needle: string, radius = 70): string {
  const flat = body.replace(/\s+/g, " ").trim();
  // O texto dobrado tem o mesmo tamanho do original quando não há caracteres que se desfazem; senão, cai para o começo.
  const folded = foldText(flat);
  const at = folded.length === flat.length ? folded.indexOf(needle) : -1;
  if (at < 0) return flat.length > radius * 2 ? `${flat.slice(0, radius * 2)}…` : flat;
  const start = Math.max(0, at - radius);
  const end = Math.min(flat.length, at + needle.length + radius);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end)}${end < flat.length ? "…" : ""}`;
}
