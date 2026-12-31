/** Lembra, neste navegador e por pessoa, qual novidade já foi vista. Regras puras + um pouco de armazenamento. */

const key = (userId: string) => `discord-lite:whats-new-seen:${userId}`;

export type WhatsNewDecision = "show" | "mark" | "none";

/**
 * O que fazer ao abrir o app:
 * - já viu a mais nova: nada;
 * - nunca viu nada e ainda não terminou o tutorial (pessoa nova): só marca como vista, o tutorial já apresenta o app;
 * - senão: mostra.
 */
export function decideWhatsNew(seenId: string | null, latestId: string, firstRunDone: boolean): WhatsNewDecision {
  if (seenId === latestId) return "none";
  if (seenId === null && !firstRunDone) return "mark";
  return "show";
}

export function readSeen(userId: string): string | null {
  try {
    return localStorage.getItem(key(userId));
  } catch {
    return null;
  }
}

export function markSeen(userId: string, latestId: string): void {
  try {
    localStorage.setItem(key(userId), latestId);
  } catch {
    // Sem armazenamento: a janela pode voltar na próxima abertura, só isso.
  }
}
