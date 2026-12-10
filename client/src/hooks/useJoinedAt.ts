import { useRoomContext } from "@livekit/components-react";
import type { Participant } from "livekit-client";
import { clockOffset, joinedAtHere } from "../lib/callClock";

// Quando cada pessoa foi vista pela primeira vez aqui (relógio local). É o plano B se o LiveKit não disser quando ela entrou.
const firstSeen = new WeakMap<object, number>();
// A hora de entrada que o LiveKit informou (relógio do servidor), lida uma vez e guardada.
const serverJoined = new WeakMap<object, number | null>();

function seenAt(participant: Participant): number {
  let value = firstSeen.get(participant);
  if (value === undefined) {
    value = Date.now();
    firstSeen.set(participant, value);
  }
  return value;
}

function serverJoinedAt(participant: Participant): number | null {
  if (serverJoined.has(participant)) return serverJoined.get(participant) ?? null;
  // Lido por acesso solto de propósito: se a versão do LiveKit não tiver o campo, caímos no plano B sem erro.
  const raw = (participant as unknown as { joinedAt?: unknown }).joinedAt;
  const ms = raw instanceof Date ? raw.getTime() : null;
  const value = ms !== null && Number.isFinite(ms) && ms > 0 ? ms : null;
  serverJoined.set(participant, value);
  return value;
}

/**
 * O instante (no relógio deste computador) em que a pessoa entrou na chamada.
 * Usa a hora do servidor corrigida pela diferença de relógio; sem ela, conta desde que a vimos aparecer.
 */
export function useJoinedAt(participant: Participant): number {
  const room = useRoomContext();
  const local = room.localParticipant;
  const offset = clockOffset(serverJoinedAt(local), seenAt(local));
  const server = serverJoinedAt(participant);
  return server === null ? seenAt(participant) : joinedAtHere(server, offset);
}
