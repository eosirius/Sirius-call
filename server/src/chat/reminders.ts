import { randomBytes } from "node:crypto";
import type { DbStore } from "../storage/database.js";
import type { ReminderRecord } from "../storage/types.js";
import { formatDuration } from "../groups/moderation.js";
import { accessFor } from "./chat.js";
import { parseWhen, REMINDER_TIME_LIMITS } from "./reminderTime.js";

// Lembretes pessoais (/lembrar). Ficam em `Database.reminders` (até REMINDER_LIMITS.perUser por pessoa); um vigia no servidor
// (`startReminderSweeper`) dispara os vencidos: ao vivo (evento SSE "reminder") para quem está com o app aberto e, com o app
// fechado, por Web Push/FCM/APNs (push/announce.ts). Cada lembrete dispara uma vez e some. Só quem criou vê e cancela o seu.
// O servidor pode dormir (Render gratuito): ao acordar, o vigia dispara o que venceu, marcado como "atrasado".

export const REMINDER_LIMITS = { perUser: 20, textMax: 200, lateAfterMs: 2 * 60_000, sweepEveryMs: 10_000 } as const;

/** Como o app vê um lembrete. */
export interface ReminderView {
  id: string;
  text: string;
  dueAt: number;
  channelId: string;
  createdAt: number;
  /** Só no aviso: o horário já tinha passado há mais de 2 minutos (o servidor estava dormindo ou fora do ar). */
  late?: boolean;
  /** Aviso de um evento (começa em 15 min, começou, cancelado): o app mostra "Evento" no lugar de "Lembrete" e sem "Adiar". */
  kind?: "event";
}

const viewOf = (r: ReminderRecord): ReminderView => ({ id: r.id, text: r.text, dueAt: r.dueAt, channelId: r.channelId, createdAt: r.createdAt });

export const REMINDER_USAGE = "/lembrar 20min tirar a pizza · /lembrar amanhã 9h chamar a mãe · /lembrar lista · /lembrar cancelar <código>";

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
const QUOTES: [string, string][] = [
  ['"', '"'],
  ["“", "”"],
  ["'", "'"],
  ["‘", "’"],
  ["«", "»"],
];

/** O texto do lembrete: sem aspas em volta, sem controle, espaços simples. */
export function cleanReminderText(input: string): string {
  let t = input.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  for (const [open, close] of QUOTES) {
    if (t.length >= 2 && t.startsWith(open) && t.endsWith(close)) {
      t = t.slice(1, -1).trim();
      break;
    }
  }
  return t;
}

export function listReminders(db: DbStore, userId: string): ReminderView[] {
  return (db.get().reminders ?? []).filter((r) => r.userId === userId).sort((a, b) => a.dueAt - b.dueAt).map(viewOf);
}

export type ReminderFailure = { ok: false; status: 400 | 404 | 409; message: string };

/** Cria o lembrete. O limite por pessoa é conferido dentro da gravação (dois pedidos ao mesmo tempo não o furam). */
export async function createReminder(
  db: DbStore,
  userId: string,
  channelId: string,
  dueAt: number,
  rawText: string,
  now: number = Date.now()
): Promise<{ ok: true; reminder: ReminderView } | ReminderFailure> {
  const text = cleanReminderText(rawText);
  if (!text) return { ok: false, status: 400, message: "Faltou o texto do lembrete. Exemplo: /lembrar 20min tirar a pizza" };
  if (text.length > REMINDER_LIMITS.textMax) return { ok: false, status: 400, message: `O texto do lembrete tem no máximo ${REMINDER_LIMITS.textMax} caracteres.` };
  if (!Number.isFinite(dueAt) || dueAt < now + REMINDER_TIME_LIMITS.minMs) return { ok: false, status: 400, message: "O lembrete mais curto é de 10 segundos." };
  if (dueAt > now + REMINDER_TIME_LIMITS.maxMs) return { ok: false, status: 400, message: "O lembrete mais distante é de 1 ano." };
  return db.update((data) => {
    const list = (data.reminders ??= []);
    const mine = list.filter((r) => r.userId === userId);
    if (mine.length >= REMINDER_LIMITS.perUser) {
      return { ok: false, status: 409, message: `Você já tem ${REMINDER_LIMITS.perUser} lembretes ativos. Cancele algum com /lembrar lista.` } as const;
    }
    let id = randomBytes(2).toString("hex");
    while (mine.some((r) => r.id === id)) id = randomBytes(2).toString("hex");
    const record: ReminderRecord = { id, userId, channelId, text, dueAt, createdAt: now };
    list.push(record);
    return { ok: true, reminder: viewOf(record) } as const;
  });
}

/** Cancela um lembrete seu (ou todos, com `"all"`). Devolve quantos saíram. */
export async function cancelReminders(db: DbStore, userId: string, which: string | "all"): Promise<number> {
  const before = (db.get().reminders ?? []).filter((r) => r.userId === userId && (which === "all" || r.id === which)).length;
  if (before === 0) return 0;
  await db.update((data) => {
    data.reminders = (data.reminders ?? []).filter((r) => !(r.userId === userId && (which === "all" || r.id === which)));
  });
  return before;
}

/** O que a rota responde ao "/lembrar ...". `kind` diz ao app o que mostrar (aviso, lista ou confirmação do cancelamento). */
export type ReminderCommandResult =
  | { ok: true; kind: "created"; reminder: ReminderView; notice: string }
  | { ok: true; kind: "list"; reminders: ReminderView[]; notice: string }
  | { ok: true; kind: "cancelled"; count: number; notice: string }
  | ReminderFailure;

/**
 * Atende "/lembrar <argumentos>" de quem tem acesso ao canal. Não escreve nada no canal: a resposta é só de quem pediu.
 *   lista | listar        -> os seus lembretes
 *   cancelar <código>|todos
 *   <quando> <texto>      -> cria
 */
export async function runReminderCommand(db: DbStore, userId: string, channelId: string, args: string, now: number = Date.now()): Promise<ReminderCommandResult> {
  if (!accessFor(db, userId, channelId)) return { ok: false, status: 404, message: "Conversa não encontrada." };
  const text = args.trim();
  if (!text) return { ok: false, status: 400, message: `Como usar: ${REMINDER_USAGE}` };

  const word = /^(\p{L}+)(?:[ \t]+(.*))?$/su.exec(text);
  const verb = word?.[1].toLowerCase();
  if (verb && ["lista", "listar", "ver", "list"].includes(verb)) {
    const reminders = listReminders(db, userId);
    return { ok: true, kind: "list", reminders, notice: reminders.length === 0 ? "Você não tem lembretes ativos." : `Você tem ${reminders.length} lembrete${reminders.length === 1 ? "" : "s"} ativo${reminders.length === 1 ? "" : "s"}.` };
  }
  if (verb && ["cancelar", "apagar", "remover", "cancel"].includes(verb)) {
    const target = (word?.[2] ?? "").trim().replace(/^#/, "").toLowerCase();
    if (!target) return { ok: false, status: 400, message: "Qual lembrete? Use /lembrar cancelar <código> (o código aparece em /lembrar lista) ou /lembrar cancelar todos." };
    const all = target === "todos" || target === "tudo";
    if (!all && !/^[a-f0-9]{4}$/.test(target)) return { ok: false, status: 400, message: "Código inválido. Ele tem 4 letras/números e aparece em /lembrar lista." };
    const count = await cancelReminders(db, userId, all ? "all" : target);
    if (count === 0) return { ok: false, status: 404, message: all ? "Você não tem lembretes ativos." : `Não achei o lembrete ${target}. Veja os seus com /lembrar lista.` };
    return { ok: true, kind: "cancelled", count, notice: all ? `${count} lembrete${count === 1 ? "" : "s"} cancelado${count === 1 ? "" : "s"}.` : `Lembrete ${target} cancelado.` };
  }

  const when = parseWhen(text, now);
  if (!when.ok) return { ok: false, status: 400, message: when.message };
  const created = await createReminder(db, userId, channelId, when.dueAt, when.rest, now);
  if (!created.ok) return created;
  return { ok: true, kind: "created", reminder: created.reminder, notice: `⏰ Lembrete ${created.reminder.id} marcado para daqui a ${formatDuration(when.dueAt - now)}: ${created.reminder.text}` };
}

export interface ReminderDeps {
  /** Entrega o aviso (ao vivo e/ou push). Devolve false se ninguém recebeu (sem app aberto e sem aparelho com push). */
  deliver: (record: ReminderRecord, view: ReminderView) => Promise<boolean> | boolean;
}

/** Sem ninguém para receber, o lembrete espera e tenta de novo a cada minuto, até 24 h depois do horário (quem volta ao app o vê). */
export const REMINDER_RETRY = { everyMs: 60_000, giveUpAfterMs: 24 * 3600_000 } as const;

/**
 * Dispara os lembretes vencidos. Primeiro tira da lista (gravando), depois entrega: se o servidor cair no meio, o lembrete se
 * perde em vez de tocar duas vezes. Quem ninguém recebeu volta para a lista (veja REMINDER_RETRY). Devolve quantos foram entregues.
 */
export async function fireDueReminders(db: DbStore, deps: ReminderDeps, now: number = Date.now()): Promise<number> {
  const ready = (r: ReminderRecord): boolean => r.dueAt <= now && (r.retryAt ?? 0) <= now;
  if (!(db.get().reminders ?? []).some(ready)) return 0;
  const due = await db.update((data) => {
    const all = data.reminders ?? [];
    const fire = all.filter(ready);
    if (fire.length > 0) data.reminders = all.filter((r) => !ready(r));
    return fire;
  });
  let delivered = 0;
  const missed: ReminderRecord[] = [];
  for (const record of due) {
    const view: ReminderView = { ...viewOf(record), ...(now - record.dueAt > REMINDER_LIMITS.lateAfterMs ? { late: true } : {}) };
    try {
      if (await deps.deliver(record, view)) delivered++;
      else if (now - record.dueAt < REMINDER_RETRY.giveUpAfterMs) missed.push({ ...record, retryAt: now + REMINDER_RETRY.everyMs });
    } catch (err) {
      console.error("Lembrete: falha ao avisar:", err instanceof Error ? err.message : err);
    }
  }
  if (missed.length > 0) await db.update((data) => void (data.reminders = [...(data.reminders ?? []), ...missed]));
  return delivered;
}

let sweeping = false;

/** Liga o vigia (a cada 10 s). Chamado uma vez ao iniciar o servidor. */
export function startReminderSweeper(db: DbStore, deps: ReminderDeps): NodeJS.Timeout {
  const timer = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    void fireDueReminders(db, deps)
      .catch(() => 0)
      .finally(() => {
        sweeping = false;
      });
  }, REMINDER_LIMITS.sweepEveryMs);
  timer.unref();
  return timer;
}
