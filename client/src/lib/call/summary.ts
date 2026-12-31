/** O aviso "Você ficou X na chamada" que aparece no lobby depois de sair. Puro, sem React. */

/** Chamadas mais curtas que isto não ganham aviso (entrar e sair na hora, ou cair e voltar). */
export const SUMMARY_MIN_MS = 60_000;

/** "12 min", "1 h" ou "1 h 05 min". */
export function formatCallLength(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${String(minutes).padStart(2, "0")} min`;
}

/** A frase do aviso, ou null se a chamada foi curta demais (ou o tempo não faz sentido). */
export function callSummaryText(ms: number): string | null {
  if (!Number.isFinite(ms) || ms < SUMMARY_MIN_MS) return null;
  return `Você ficou ${formatCallLength(ms)} na chamada.`;
}
