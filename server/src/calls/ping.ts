import { hasBlocked } from "../friends/friends.js";
import { displayNameOf } from "../groups/audit.js";
import { canViewChannel } from "../groups/channelAccess.js";
import { channelRoomName } from "../groups/groups.js";
import { nameInGroup } from "../groups/nicknames.js";
import { fail, ok, type GroupResult } from "../groups/result.js";
import { standingOf } from "../groups/roles.js";
import { callAccessOf } from "../services/groupAccess.js";
import type { RoomSummary } from "../services/livekit.js";
import type { DbStore } from "../storage/database.js";

/**
 * "Chamar para a chamada": quem está numa chamada de canal de voz avisa outro membro da constelação ("Mara te chamou para
 * #geral"), com um botão para entrar. É só um aviso: não toca no registro do grupo nem dá acesso a nada (quem entra continua
 * passando pelo mesmo token de sempre). Este arquivo só decide SE pode chamar; quem entrega é push/announce.ts.
 */
export const PING_LIMITS = {
  /** Intervalo mínimo entre dois chamados da mesma pessoa para a mesma pessoa. */
  pairCooldownMs: 60_000,
} as const;

export interface PingTarget {
  groupId: string;
  groupName: string;
  channelId: string;
  channelName: string;
  /** Quem chamou: o nome na constelação (apelido, se tem). */
  fromId: string;
  fromName: string;
  targetId: string;
  /** O alvo bloqueou quem chamou: o aviso não sai, mas quem chamou não fica sabendo (bloqueio é silencioso). */
  silenced: boolean;
}

function subjectOfIdentity(identity: string): string {
  const dot = identity.indexOf(".");
  return dot === -1 ? identity : identity.slice(0, dot);
}

const lastPing = new Map<string, number>();

/** Esquece os registros de teste/antigos (a lista não cresce sem fim). */
function prune(now: number): void {
  if (lastPing.size < 500) return;
  for (const [key, at] of lastPing) if (now - at >= PING_LIMITS.pairCooldownMs) lastPing.delete(key);
}

export function resetPingCooldowns(): void {
  lastPing.clear();
}

/**
 * Confere se `actorId` pode chamar `targetId` para o canal. Não grava nada: o intervalo só começa a contar em `notePing`,
 * depois que o aviso saiu.
 */
export function checkPing(
  db: DbStore,
  rooms: readonly RoomSummary[],
  actorId: string,
  groupId: string,
  channelId: string,
  targetId: string,
  now: number = Date.now()
): GroupResult<PingTarget> {
  const data = db.get();
  const group = data.groups.find((g) => g.id === groupId);
  const channel = group?.channels.find((c) => c.id === channelId);
  if (!group || !channel || !standingOf(group, actorId) || !canViewChannel(group, channel, actorId)) return fail("not-found");
  if (channel.type === "text") return fail("bad-input"); // canal só de texto não tem chamada
  if (targetId === actorId) return fail("self");
  if (!standingOf(group, targetId)) return fail("not-found");
  if (!canViewChannel(group, channel, targetId)) return fail("not-found");

  const actorAccess = callAccessOf(group, actorId, now, channel);
  if (!actorAccess?.connect) return fail("forbidden");
  const targetAccess = callAccessOf(group, targetId, now, channel);
  if (!targetAccess?.connect) return fail("cannot-join");

  const room = rooms.find((r) => r.name === channelRoomName(channel.id));
  const inRoom = new Set((room?.participants ?? []).map((p) => subjectOfIdentity(p.identity)));
  if (!inRoom.has(actorId)) return fail("not-in-call");
  if (inRoom.has(targetId)) return fail("already-there");

  const last = lastPing.get(`${actorId}>${targetId}`);
  if (last !== undefined && now - last < PING_LIMITS.pairCooldownMs) return fail("too-soon");

  return ok({
    groupId: group.id,
    groupName: group.name,
    channelId: channel.id,
    channelName: channel.name,
    fromId: actorId,
    fromName: nameInGroup(group, actorId, displayNameOf(data, actorId)),
    targetId,
    silenced: hasBlocked(db, targetId, actorId),
  });
}

/** Começa a contar o intervalo entre estes dois. */
export function notePing(actorId: string, targetId: string, now: number = Date.now()): void {
  prune(now);
  lastPing.set(`${actorId}>${targetId}`, now);
}
