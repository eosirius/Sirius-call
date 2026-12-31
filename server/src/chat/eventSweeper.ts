import { formatDuration } from "../groups/moderation.js";
import type { DbStore } from "../storage/database.js";
import type { ReminderRecord } from "../storage/types.js";
import { accessFor } from "./chat.js";
import { EVENT_LIMITS } from "./events.js";
import type { ReminderView } from "./reminders.js";

// Avisos dos eventos: "começa em 15 min" e "começou" para quem disse "vou" ou "talvez", e "cancelado". Reaproveitam o caminho
// do lembrete (cartão ao vivo se o app está aberto; senão push). Cada aviso sai UMA vez: o vigia grava a marca antes de entregar,
// então se o servidor cair no meio o aviso se perde em vez de tocar duas vezes (e sem retry, ao contrário do lembrete pessoal:
// "o evento começou" que chega horas depois não ajuda ninguém).

export const EVENT_NOTICE = { sweepEveryMs: 30_000, startGraceMs: 30 * 60_000 } as const;

export interface EventNoticeDeps {
  deliver: (record: ReminderRecord, view: ReminderView) => Promise<boolean> | boolean;
}

/** Monta o aviso de evento de uma pessoa no formato do lembrete. */
export function eventNotice(userId: string, channelId: string, text: string, tag: string, now: number): { record: ReminderRecord; view: ReminderView } {
  const record: ReminderRecord = { id: tag, userId, channelId, text, dueAt: now, createdAt: now };
  return { record, view: { id: tag, text, dueAt: now, channelId, createdAt: now, kind: "event" } };
}

/** Entrega um aviso a cada pessoa (as que ainda leem o canal). Erros de um não impedem os outros. */
export async function sendEventNotices(db: DbStore, deps: EventNoticeDeps, userIds: readonly string[], channelId: string, text: string, tag: string, now: number): Promise<number> {
  let delivered = 0;
  for (const userId of userIds) {
    if (!accessFor(db, userId, channelId)) continue;
    const { record, view } = eventNotice(userId, channelId, text, tag, now);
    try {
      if (await deps.deliver(record, view)) delivered++;
    } catch (err) {
      console.error("Evento: falha ao avisar:", err instanceof Error ? err.message : err);
    }
  }
  return delivered;
}

interface Pending {
  channelId: string;
  messageId: number;
  title: string;
  startsAt: number;
  kind: "before" | "start";
  users: string[];
}

/** Dispara os avisos que venceram. Devolve quantas entregas saíram. */
export async function runEventNotices(db: DbStore, deps: EventNoticeDeps, now: number = Date.now()): Promise<number> {
  const events = Object.values(db.get().events ?? {});
  const due = events.some((e) => !e.cancelled && ((!e.notifiedBefore && now >= e.startsAt - EVENT_LIMITS.remindBeforeMs) || (!e.notifiedStart && now >= e.startsAt)));
  if (!due) return 0;
  const pending = await db.update((data) => {
    const out: Pending[] = [];
    for (const e of Object.values(data.events ?? {})) {
      if (e.cancelled) continue;
      const users = Object.entries(e.rsvps)
        .filter(([, answer]) => answer !== "no")
        .map(([id]) => id);
      const base = { channelId: e.channelId, messageId: e.messageId, title: e.title, startsAt: e.startsAt, users };
      if (!e.notifiedBefore && now >= e.startsAt - EVENT_LIMITS.remindBeforeMs) {
        e.notifiedBefore = now;
        // Se o servidor só acordou depois do início, o aviso "daqui a 15 min" não faz mais sentido.
        if (now < e.startsAt) out.push({ ...base, kind: "before" });
      }
      if (!e.notifiedStart && now >= e.startsAt) {
        e.notifiedStart = now;
        // Muito depois da hora (servidor dormindo): não avisa.
        if (now - e.startsAt <= EVENT_NOTICE.startGraceMs) out.push({ ...base, kind: "start" });
      }
    }
    return out;
  });
  let delivered = 0;
  for (const p of pending) {
    const text = p.kind === "before" ? `Começa em ${formatDuration(Math.max(60_000, p.startsAt - now))}: ${p.title}` : `Começou: ${p.title}`;
    delivered += await sendEventNotices(db, deps, p.users, p.channelId, text, `evt:${p.channelId}:${p.messageId}:${p.kind}`, now);
  }
  return delivered;
}

let sweeping = false;

/** Liga o vigia dos eventos (a cada 30 s). Chamado uma vez ao iniciar o servidor. */
export function startEventSweeper(db: DbStore, deps: EventNoticeDeps): NodeJS.Timeout {
  const timer = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    void runEventNotices(db, deps)
      .catch(() => 0)
      .finally(() => {
        sweeping = false;
      });
  }, EVENT_NOTICE.sweepEveryMs);
  timer.unref();
  return timer;
}
