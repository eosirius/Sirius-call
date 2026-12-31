// Timeout (silenciar por um tempo) e modo lento (intervalo entre mensagens) de uma constelação.
//
// Timeout: guardado no grupo (`GroupRecord.timeouts`), então sobrevive a reiniciar o servidor. Vale pelo relógio, sem job:
// quem pergunta ("está em timeout?") compara `until` com a hora de agora, e o que já passou é limpo na próxima gravação.
// Enquanto dura, a pessoa não escreve, não reage e não entra em chamadas (a chamada em que estava é encerrada: ver
// services/groupAccess.ts, que lê `activeTimeout`).
//
// Modo lento: `ChannelRecord.slowmodeMs`. Só a hora da última mensagem de cada pessoa por canal fica na memória (se o
// servidor reiniciar, o intervalo recomeça do zero: é só um freio, não uma regra de segurança).

import type { DbStore } from "../storage/database.js";
import type { ChannelRecord, GroupRecord, TimeoutRecord } from "../storage/types.js";
import { pushAudit } from "./audit.js";
import { authorizedGroup, moderationTarget } from "./groups.js";
import { fail, ok, type GroupResult } from "./result.js";

export const TIMEOUT_LIMITS = {
  minMs: 60_000,
  maxMs: 28 * 24 * 60 * 60 * 1000,
  reasonMax: 120,
} as const;

/** Os intervalos que o modo lento aceita (0 = desligado). */
export const SLOWMODE_OPTIONS: readonly number[] = [0, 5_000, 10_000, 30_000, 60_000, 300_000, 600_000, 1_800_000];

export function isSlowmodeValue(value: unknown): value is number {
  return typeof value === "number" && SLOWMODE_OPTIONS.includes(value);
}

/** "5 s", "10 min", "2 h 5 min", "3 d": para mensagens e para o registro. */
export function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  if (totalSec < 60) return `${totalSec} s`;
  const min = Math.floor(totalSec / 60);
  if (min < 60) return `${min} min${totalSec % 60 > 0 && min < 10 ? ` ${totalSec % 60} s` : ""}`;
  const hours = Math.floor(min / 60);
  if (hours < 48) return `${hours} h${min % 60 > 0 ? ` ${min % 60} min` : ""}`;
  return `${Math.floor(hours / 24)} d`;
}

/** O timeout que vale agora para a pessoa neste grupo (ou null). */
export function activeTimeout(group: GroupRecord, subjectId: string, now: number = Date.now()): TimeoutRecord | null {
  const record = group.timeouts?.[subjectId];
  return record && record.until > now ? record : null;
}

function cleanReason(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, TIMEOUT_LIMITS.reasonMax);
  return text.length > 0 ? text : null;
}

function dropExpired(group: GroupRecord, now: number): void {
  if (!group.timeouts) return;
  for (const [id, record] of Object.entries(group.timeouts)) if (record.until <= now) delete group.timeouts[id];
  if (Object.keys(group.timeouts).length === 0) delete group.timeouts;
}

/** Grava um timeout (usado pelo AutoMod e pela rota). Chame dentro de `db.update`. */
export function writeTimeout(group: GroupRecord, targetId: string, until: number, by: string, reason: string | null, now: number): void {
  dropExpired(group, now);
  group.timeouts = { ...(group.timeouts ?? {}), [targetId]: { until, by, at: now, reason } };
}

/**
 * Coloca uma pessoa em timeout. Exige "members.timeout" e nível estritamente maior que o do alvo (mesma regra de expulsar).
 * Dar timeout de novo troca o anterior (serve para aumentar ou diminuir).
 */
export async function setMemberTimeout(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string,
  durationMs: unknown,
  reason: unknown,
  now: number = Date.now()
): Promise<GroupResult<{ until: number }>> {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || !Number.isInteger(durationMs)) return fail("bad-input");
  if (durationMs < TIMEOUT_LIMITS.minMs || durationMs > TIMEOUT_LIMITS.maxMs) return fail("bad-input");
  return db.update((data) => {
    const found = moderationTarget(data.groups, actorId, groupId, targetId, "members.timeout");
    if (!found.ok) return found;
    const why = cleanReason(reason);
    const until = now + durationMs;
    writeTimeout(found.value, targetId, until, actorId, why, now);
    pushAudit(data, found.value, { at: now, action: "member.timeout", actorId, targetId, detail: `${formatDuration(durationMs)}${why ? ` · ${why}` : ""}`.slice(0, 160) });
    return ok({ until });
  });
}

/** Tira o timeout antes da hora. Repetir não é erro (devolve `cleared: false`). */
export async function clearMemberTimeout(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string,
  now: number = Date.now()
): Promise<GroupResult<{ cleared: boolean }>> {
  return db.update((data) => {
    const found = moderationTarget(data.groups, actorId, groupId, targetId, "members.timeout");
    if (!found.ok) return found;
    const group = found.value;
    const had = activeTimeout(group, targetId, now) !== null;
    if (group.timeouts?.[targetId]) delete group.timeouts[targetId];
    dropExpired(group, now);
    if (had) pushAudit(data, group, { at: now, action: "member.untimeout", actorId, targetId });
    return ok({ cleared: had });
  });
}

/** Liga, muda ou desliga o modo lento de um canal. Exige "channels.edit". */
export async function setChannelSlowmode(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  slowmodeMs: unknown,
  now: number = Date.now()
): Promise<GroupResult<ChannelRecord>> {
  if (!isSlowmodeValue(slowmodeMs)) return fail("bad-input");
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const channel = found.value.group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    if ((channel.slowmodeMs ?? 0) === slowmodeMs) return ok(channel);
    if (slowmodeMs === 0) delete channel.slowmodeMs;
    else channel.slowmodeMs = slowmodeMs;
    pushAudit(data, found.value.group, { at: now, action: "channel.slowmode", actorId, detail: `${channel.name}: ${slowmodeMs === 0 ? "desligado" : formatDuration(slowmodeMs)}`.slice(0, 120) });
    return ok(channel);
  });
}

// ---- Modo lento em andamento (memória) --------------------------------------------------------------------------

const lastSent = new Map<string, number>();
const SLOWMODE_MEMORY_MAX = 20_000;

const sentKey = (channelId: string, subjectId: string) => `${channelId}|${subjectId}`;

/** Quanto falta (ms) para a pessoa poder escrever de novo neste canal; 0 = já pode. */
export function slowmodeWait(channelId: string, subjectId: string, slowmodeMs: number, now: number): number {
  if (slowmodeMs <= 0) return 0;
  const last = lastSent.get(sentKey(channelId, subjectId));
  if (last === undefined) return 0;
  return Math.max(0, last + slowmodeMs - now);
}

/** Anota que a pessoa acabou de escrever (só chame quando a mensagem passou por tudo). */
export function noteSent(channelId: string, subjectId: string, slowmodeMs: number, now: number): void {
  if (slowmodeMs <= 0) return;
  if (lastSent.size >= SLOWMODE_MEMORY_MAX) {
    const cutoff = now - 60 * 60 * 1000;
    for (const [key, at] of lastSent) if (at < cutoff) lastSent.delete(key);
    if (lastSent.size >= SLOWMODE_MEMORY_MAX) lastSent.clear();
  }
  lastSent.set(sentKey(channelId, subjectId), now);
}

/** Só para os testes. */
export function resetSlowmodeMemory(): void {
  lastSent.clear();
}
