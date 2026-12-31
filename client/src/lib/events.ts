// Eventos (/evento): textos de horário, estado pelo relógio daqui e o arquivo de agenda (.ics). Funções puras.
import type { EventView, EventStatus } from "./api";

/** Espelha server/src/chat/events.ts: passada esta janela do início, o evento conta como encerrado. */
export const EVENT_LIVE_MS = 3 * 3600_000;
const pad = (n: number): string => String(n).padStart(2, "0");
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** O estado visto do relógio daqui (o do servidor muda sozinho com o tempo, sem avisar ninguém). */
export function statusNow(event: Pick<EventView, "status" | "startsAt" | "cancelled">, now: number = Date.now()): EventStatus {
  if (event.cancelled || event.status === "cancelled") return "cancelled";
  if (now >= event.startsAt + EVENT_LIVE_MS) return "ended";
  return now >= event.startsAt ? "live" : "upcoming";
}

/** "hoje às 20:00", "amanhã às 20:00", "sex, 01/01 às 20:00" (com o ano se não for o atual). No fuso de quem olha. */
export function formatStart(startsAt: number, now: number = Date.now()): string {
  const due = new Date(startsAt);
  const today = new Date(now);
  const day = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(due) - day(today)) / 86_400_000);
  const clock = `${pad(due.getHours())}:${pad(due.getMinutes())}`;
  if (days === 0) return `hoje às ${clock}`;
  if (days === 1) return `amanhã às ${clock}`;
  const date = `${pad(due.getDate())}/${pad(due.getMonth() + 1)}${due.getFullYear() !== today.getFullYear() ? `/${due.getFullYear()}` : ""}`;
  return `${WEEKDAYS[due.getDay()]}, ${date} às ${clock}`;
}

/** "Começa em 2 h", "Começa em 3 dias", "Acontecendo agora", "Encerrado", "Cancelado". */
export function statusLabel(event: Pick<EventView, "status" | "startsAt" | "cancelled">, now: number = Date.now()): string {
  const status = statusNow(event, now);
  if (status === "cancelled") return "Cancelado";
  if (status === "ended") return "Encerrado";
  if (status === "live") return "Acontecendo agora";
  const diff = event.startsAt - now;
  const min = Math.max(1, Math.round(diff / 60_000));
  if (min < 60) return `Começa em ${min} min`;
  const hours = Math.round(diff / 3_600_000);
  if (hours < 24) return `Começa em ${hours} h`;
  const days = Math.round(diff / 86_400_000);
  return `Começa em ${days} ${days === 1 ? "dia" : "dias"}`;
}

/** "Ana, Bia e mais 2". */
export function namesLine(people: { name: string }[], total: number): string {
  const names = people.slice(0, 3).map((p) => p.name);
  const rest = total - names.length;
  if (rest > 0) return `${names.join(", ")} e mais ${rest}`;
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? "");
}

const icsDate = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
};
const icsText = (text: string): string => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** O arquivo de agenda (.ics, iCalendar) do evento: abre no Google Agenda, Outlook, Apple Calendário... Dura 2 h. */
export function buildIcs(event: Pick<EventView, "title" | "description" | "startsAt">, uid: string): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sirius-call//Eventos//PT",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${uid}@sirius-call`,
    `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(event.startsAt)}`,
    `DTEND:${icsDate(event.startsAt + 2 * 3600_000)}`,
    `SUMMARY:${icsText(event.title)}`,
    ...(event.description ? [`DESCRIPTION:${icsText(event.description)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}

/** Baixa o .ics pelo navegador (a pessoa clicou em "Adicionar à agenda"). */
export function downloadIcs(event: Pick<EventView, "title" | "description" | "startsAt">, uid: string): void {
  const blob = new Blob([buildIcs(event, uid)], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${event.title.replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 40) || "evento"}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
