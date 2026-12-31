import { isGuestId } from "../auth/sessions.js";
import { groupOfChannel, nameInGroup } from "../groups/nicknames.js";
import type { DbStore } from "../storage/database.js";
import type { EventRecord, RsvpAnswer } from "../storage/types.js";
import { parseWhen } from "./reminderTime.js";

// Eventos do chat (/evento). A mensagem do canal leva só "📅 título"; o evento (horário, descrição, quem vai) fica em
// `Database.events`, chave `<canal>:<id da mensagem>`. Aqui: ler o comando, os dados e a visão que o app recebe.
// Quem pode responder/cancelar é decidido em eventActions.ts; o aviso de início, em eventSweeper.ts.

export const EVENT_LIMITS = {
  title: 100,
  description: 500,
  perChannel: 30,
  /** Começar em menos que isso não é evento marcado (use a chamada). */
  minAheadMs: 60_000,
  /** Passado este tempo do início, o evento conta como encerrado (não aceita resposta e sai da lista). */
  liveForMs: 3 * 3600_000,
  /** Aviso antes do início. */
  remindBeforeMs: 15 * 60_000,
  peopleListed: 100,
} as const;

export const EVENT_USAGE = "/evento sexta 20h Noite de jogos | traga o controle";

export type EventStatus = "upcoming" | "live" | "ended" | "cancelled";

export interface EventPerson {
  id: string;
  name: string;
}

/** Como o app vê um evento. As respostas não são secretas: a lista de quem vai aparece para todos. */
export interface EventView {
  title: string;
  description: string;
  startsAt: number;
  createdBy: string;
  createdByName: string;
  status: EventStatus;
  counts: { yes: number; maybe: number; no: number };
  people: { yes: EventPerson[]; maybe: EventPerson[]; no: EventPerson[] };
  cancelled: boolean;
}

/** Evento de uma conversa, para a lista "/eventos". */
export interface UpcomingEvent {
  channelId: string;
  messageId: number;
  channelName: string;
  groupName: string;
  event: EventView;
}

export interface NewEvent {
  startsAt: number;
  title: string;
  description: string;
}

export const eventKey = (channelId: string, messageId: number): string => `${channelId}:${messageId}`;
export const eventBody = (title: string): string => `📅 ${title}`;

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
const tidy = (text: string): string => text.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();

/**
 * Lê "/evento <quando> <título> | <descrição>". O "quando" é o mesmo do /lembrar (sexta 20h, 25/12 20:00, amanhã 9h, 2h30m...).
 * Sem hora, o horário padrão é 9h (regra do parseWhen).
 */
export function parseEventCommand(args: string, now: number): { ok: true; event: NewEvent } | { ok: false; message: string } {
  const text = args.trim();
  if (!text) return { ok: false, message: `Como usar: ${EVENT_USAGE}` };
  const when = parseWhen(text, now);
  if (!when.ok) return { ok: false, message: `${when.message} Exemplo: ${EVENT_USAGE}` };
  const [titlePart, ...descParts] = when.rest.split("|");
  const title = tidy(titlePart ?? "");
  const description = tidy(descParts.join(" "));
  if (!title) return { ok: false, message: `Faltou o nome do evento. Exemplo: ${EVENT_USAGE}` };
  if (title.length > EVENT_LIMITS.title) return { ok: false, message: `O nome do evento tem no máximo ${EVENT_LIMITS.title} caracteres.` };
  if (description.length > EVENT_LIMITS.description) return { ok: false, message: `A descrição tem no máximo ${EVENT_LIMITS.description} caracteres.` };
  if (when.dueAt - now < EVENT_LIMITS.minAheadMs) return { ok: false, message: "O evento precisa começar daqui a pelo menos 1 minuto." };
  return { ok: true, event: { startsAt: when.dueAt, title, description } };
}

export function getEvent(db: DbStore, channelId: string, messageId: number): EventRecord | null {
  return db.get().events?.[eventKey(channelId, messageId)] ?? null;
}

export function statusOf(event: EventRecord, now: number): EventStatus {
  if (event.cancelled) return "cancelled";
  if (now >= event.startsAt + EVENT_LIMITS.liveForMs) return "ended";
  return now >= event.startsAt ? "live" : "upcoming";
}

/** Cria o evento da mensagem `messageId`. Guarda no máximo EVENT_LIMITS.perChannel por canal: os mais antigos se vão. */
export async function createEvent(db: DbStore, input: NewEvent & { channelId: string; messageId: number; createdBy: string }, now: number): Promise<EventRecord> {
  const record: EventRecord = {
    channelId: input.channelId,
    messageId: input.messageId,
    title: input.title,
    description: input.description,
    startsAt: input.startsAt,
    createdBy: input.createdBy,
    createdAt: now,
    // Quem cria já vai.
    rsvps: { [input.createdBy]: "yes" },
    cancelled: false,
    cancelledAt: null,
  };
  await db.update((data) => {
    const events = (data.events ??= {});
    events[eventKey(input.channelId, input.messageId)] = record;
    const mine = Object.entries(events)
      .filter(([, e]) => e.channelId === input.channelId)
      .sort((a, b) => a[1].messageId - b[1].messageId);
    for (const [key] of mine.slice(0, Math.max(0, mine.length - EVENT_LIMITS.perChannel))) delete events[key];
  });
  return record;
}

export type EventError = "not-found" | "event-closed" | "bad-answer";
export type EventResult<T> = { ok: true; value: T } | { ok: false; error: EventError };

export const isRsvp = (value: unknown): value is RsvpAnswer => value === "yes" || value === "maybe" || value === "no";

/** Grava a resposta de `subjectId`. `null` tira a resposta. Evento cancelado ou encerrado não muda mais. */
export async function setRsvp(db: DbStore, subjectId: string, channelId: string, messageId: number, answer: unknown, now: number): Promise<EventResult<EventRecord>> {
  if (answer !== null && !isRsvp(answer)) return { ok: false, error: "bad-answer" };
  return db.update((data) => {
    const event = data.events?.[eventKey(channelId, messageId)];
    if (!event) return { ok: false, error: "not-found" } as const;
    if (statusOf(event, now) === "cancelled" || statusOf(event, now) === "ended") return { ok: false, error: "event-closed" } as const;
    if (answer === null) delete event.rsvps[subjectId];
    else event.rsvps[subjectId] = answer;
    return { ok: true, value: event } as const;
  });
}

export async function cancelEventRecord(db: DbStore, channelId: string, messageId: number, now: number): Promise<EventResult<EventRecord & { wasCancelled: boolean }>> {
  return db.update((data) => {
    const event = data.events?.[eventKey(channelId, messageId)];
    if (!event) return { ok: false, error: "not-found" } as const;
    const wasCancelled = event.cancelled;
    if (!wasCancelled) {
      event.cancelled = true;
      event.cancelledAt = now;
    }
    return { ok: true, value: { ...event, wasCancelled } } as const;
  });
}

export async function removeEvent(db: DbStore, channelId: string, messageId: number): Promise<void> {
  if (!getEvent(db, channelId, messageId)) return;
  await db.update((data) => {
    if (data.events) delete data.events[eventKey(channelId, messageId)];
  });
}

/** Apaga os eventos de canais que acabaram (canal ou constelação apagados). */
export async function removeEventsOfChannels(db: DbStore, channelIds: readonly string[]): Promise<void> {
  const set = new Set(channelIds);
  const events = db.get().events;
  if (!events || !Object.values(events).some((e) => set.has(e.channelId))) return;
  await db.update((data) => {
    for (const [key, event] of Object.entries(data.events ?? {})) if (set.has(event.channelId)) delete data.events![key];
  });
}

export function personName(db: DbStore, channelId: string, subjectId: string): string {
  if (isGuestId(subjectId)) return db.get().sessions.find((s) => s.subjectId === subjectId)?.displayName ?? "Convidado";
  const account = db.get().users.find((u) => u.id === subjectId)?.username ?? "Alguém";
  const group = groupOfChannel(db, channelId);
  return group ? nameInGroup(group, subjectId, account) : account;
}

/** O evento como o app o vê (o relógio entra como argumento: o `status` depende dele). */
export function eventView(db: DbStore, event: EventRecord, now: number = Date.now()): EventView {
  const people: EventView["people"] = { yes: [], maybe: [], no: [] };
  const counts = { yes: 0, maybe: 0, no: 0 };
  for (const [id, answer] of Object.entries(event.rsvps)) {
    counts[answer]++;
    if (people[answer].length < EVENT_LIMITS.peopleListed) people[answer].push({ id, name: personName(db, event.channelId, id) });
  }
  return {
    title: event.title,
    description: event.description,
    startsAt: event.startsAt,
    createdBy: event.createdBy,
    createdByName: personName(db, event.channelId, event.createdBy),
    status: statusOf(event, now),
    counts,
    people,
    cancelled: event.cancelled,
  };
}
