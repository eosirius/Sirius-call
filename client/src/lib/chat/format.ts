import type { ChatMessage } from "../api";

const pad = (n: number) => String(n).padStart(2, "0");

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "14:05" hoje, "ontem 14:05", "03/12 14:05" antes disso (e com o ano se for de outro ano). */
export function formatMessageTime(timestamp: number, now: number = Date.now()): string {
  const date = new Date(timestamp);
  const today = new Date(now);
  const hhmm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (sameDay(date, today)) return hhmm;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(date, yesterday)) return `ontem ${hhmm}`;
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
  return date.getFullYear() === today.getFullYear() ? `${day} ${hhmm}` : `${day}/${date.getFullYear()} ${hhmm}`;
}

const GROUP_WINDOW_MS = 5 * 60 * 1000;

/** Mensagens seguidas da mesma pessoa, com poucos minutos entre elas, dividem o cabeçalho (nome e avatar). */
export function continuesGroup(previous: ChatMessage | undefined, message: ChatMessage): boolean {
  return (
    !!previous &&
    previous.authorId === message.authorId &&
    message.createdAt - previous.createdAt < GROUP_WINDOW_MS &&
    sameDay(new Date(previous.createdAt), new Date(message.createdAt))
  );
}
