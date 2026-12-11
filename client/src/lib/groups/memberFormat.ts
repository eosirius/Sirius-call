// Datas da lista de membros: "há 3 meses" e a data completa.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "agora há pouco", "há 5 minutos", "há 3 dias", "há 2 meses", "há 1 ano". */
export function relativeTime(at: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - at);
  if (diff < MINUTE) return "agora há pouco";
  if (diff < HOUR) {
    const n = Math.floor(diff / MINUTE);
    return `há ${n} ${n === 1 ? "minuto" : "minutos"}`;
  }
  if (diff < DAY) {
    const n = Math.floor(diff / HOUR);
    return `há ${n} ${n === 1 ? "hora" : "horas"}`;
  }
  if (diff < 30 * DAY) {
    const n = Math.floor(diff / DAY);
    return `há ${n} ${n === 1 ? "dia" : "dias"}`;
  }
  if (diff < 365 * DAY) {
    const n = Math.floor(diff / (30 * DAY));
    return `há ${n} ${n === 1 ? "mês" : "meses"}`;
  }
  const n = Math.floor(diff / (365 * DAY));
  return `há ${n} ${n === 1 ? "ano" : "anos"}`;
}

/** "10/12/2026" (horário do aparelho). */
export function fullDate(at: number): string {
  return new Date(at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Tira acentos e maiúsculas, para a busca por nome. */
export function searchKey(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
