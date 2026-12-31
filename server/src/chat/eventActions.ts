import { formatDuration } from "../groups/moderation.js";
import type { DbStore } from "../storage/database.js";
import { accessFor, type ChatError, type ChatResult } from "./chat.js";
import { cancelEventRecord, eventView, getEvent, setRsvp, statusOf, type EventView, type UpcomingEvent } from "./events.js";

// O que se pode fazer com um evento já criado. Quem pode:
//  - ver: quem lê o canal;
//  - responder (vou / talvez / não vou): quem lê o canal e pode reagir (cargo "chat.react"; fora de timeout), como uma reação;
//  - cancelar: quem criou, ou quem modera o canal com nível maior que o de quem criou (mesma regra de apagar mensagem).
// Apagar o evento é apagar a mensagem (chat.ts `removeMessage`).

const fail = (error: ChatError, message?: string): { ok: false; error: ChatError; message?: string } => ({ ok: false, error, ...(message ? { message } : {}) });
const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });

export interface EventOutcome {
  event: EventView;
  recipients: string[];
}

export function readEvent(db: DbStore, subjectId: string, channelId: string, messageId: number, now: number = Date.now()): ChatResult<EventOutcome> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  const record = getEvent(db, channelId, messageId);
  if (!record) return fail("not-found");
  return ok({ event: eventView(db, record, now), recipients: access.recipients });
}

export async function answerEvent(db: DbStore, subjectId: string, channelId: string, messageId: number, answer: unknown, now: number = Date.now()): Promise<ChatResult<EventOutcome>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (!access.canReact) return fail("no-permission");
  if (access.timeoutUntil !== null && access.timeoutUntil > now) return fail("timeout", `Você está em timeout: faltam ${formatDuration(access.timeoutUntil - now)} para poder responder.`);
  const result = await setRsvp(db, subjectId, channelId, messageId, answer, now);
  if (!result.ok) return fail(result.error === "event-closed" ? "event-closed" : result.error === "bad-answer" ? "bad-option" : "not-found");
  return ok({ event: eventView(db, result.value, now), recipients: access.recipients });
}

export async function cancelEvent(db: DbStore, subjectId: string, channelId: string, messageId: number, now: number = Date.now()): Promise<ChatResult<EventOutcome & { changed: boolean; notify: string[] }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  const record = getEvent(db, channelId, messageId);
  if (!record) return fail("not-found");
  if (record.createdBy !== subjectId && !access.canModerate(record.createdBy)) return fail("forbidden", "Só quem criou o evento (ou quem modera o canal) pode cancelá-lo.");
  if (statusOf(record, now) === "ended") return fail("event-closed");
  const result = await cancelEventRecord(db, channelId, messageId, now);
  if (!result.ok) return fail("not-found");
  // Quem tinha dito "vou" ou "talvez" (menos quem cancelou) recebe o aviso do cancelamento.
  const notify = Object.entries(result.value.rsvps)
    .filter(([id, answer]) => answer !== "no" && id !== subjectId)
    .map(([id]) => id);
  return ok({ event: eventView(db, result.value, now), recipients: access.recipients, changed: !result.value.wasCancelled, notify });
}

/** Os próximos eventos das conversas que a pessoa lê (para "/eventos"): sem cancelados nem encerrados, os mais próximos primeiro. */
export function listUpcomingEvents(db: DbStore, subjectId: string, now: number = Date.now(), limit = 20): UpcomingEvent[] {
  const out: UpcomingEvent[] = [];
  for (const record of Object.values(db.get().events ?? {})) {
    const status = statusOf(record, now);
    if (status === "cancelled" || status === "ended") continue;
    const access = accessFor(db, subjectId, record.channelId);
    if (!access) continue;
    const group = db.get().groups.find((g) => g.id === access.groupId);
    out.push({ channelId: record.channelId, messageId: record.messageId, channelName: access.channelName ?? "", groupName: group?.name ?? "", event: eventView(db, record, now) });
  }
  return out.sort((a, b) => a.event.startsAt - b.event.startsAt).slice(0, limit);
}

