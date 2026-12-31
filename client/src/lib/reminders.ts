// Textos dos lembretes (/lembrar). O horário é mostrado no relógio de quem olha (o servidor só guarda o instante).

const pad = (n: number): string => String(n).padStart(2, "0");

/** "hoje às 10:20", "amanhã às 09:00", "25/12 às 20:00" (com o ano se não for este), ou "daqui a 40 s" para o que vence logo. */
export function formatDue(dueAt: number, now: number = Date.now()): string {
  const diff = dueAt - now;
  if (diff < 90_000) return diff <= 0 ? "agora" : `daqui a ${Math.max(1, Math.round(diff / 1000))} s`;
  const due = new Date(dueAt);
  const today = new Date(now);
  const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(due) - startOfDay(today)) / 86_400_000);
  const clock = `${pad(due.getHours())}:${pad(due.getMinutes())}`;
  if (days === 0) return `hoje às ${clock}`;
  if (days === 1) return `amanhã às ${clock}`;
  const date = `${pad(due.getDate())}/${pad(due.getMonth() + 1)}${due.getFullYear() !== today.getFullYear() ? `/${due.getFullYear()}` : ""}`;
  return `${date} às ${clock}`;
}

/** A frase de confirmação quando o lembrete é criado. */
export function createdNotice(reminder: { text: string; dueAt: number }, now: number = Date.now()): string {
  return `⏰ Lembrete marcado para ${formatDue(reminder.dueAt, now)}: ${reminder.text}`;
}

/** Adiar: daqui a 10 minutos. */
export const SNOOZE_MS = 10 * 60_000;
