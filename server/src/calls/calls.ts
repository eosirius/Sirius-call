// Ligação direta entre amigos: uma chamada privada de duas pessoas que só existe enquanto toca ou está em andamento.
// Fica na MEMÓRIA do servidor (nada é gravado no banco): quando acaba, some, e a sala do LiveKit é encerrada. Com um único
// servidor basta (o mesmo vale para as conexões de tempo real, veja chat/hub.ts).

import { randomBytes } from "node:crypto";
import type { DbStore } from "../storage/database.js";
import { areFriends, hasBlocked } from "../friends/friends.js";
import { getAvatar, getBadge, getFrame } from "../profile/profile.js";

/** Prefixo das salas das ligações. Os nomes de sala rápida não aceitam ":" (veja lib/validate.ts), então nunca colidem. */
export const CALL_ROOM_PREFIX = "dc:";

export function isCallRoom(roomName: string): boolean {
  return roomName.startsWith(CALL_ROOM_PREFIX);
}

export function callRoomName(callId: string): string {
  return `${CALL_ROOM_PREFIX}${callId}`;
}

/** Quanto tempo a ligação toca antes de virar "chamada perdida". */
export const RING_MS = 45_000;
/** Depois de atender, quanto tempo a sala pode ficar com menos de duas pessoas antes de a ligação ser encerrada sozinha. */
export const LONE_MS = 30_000;
/** Tempo para a segunda pessoa entrar na sala depois de atender, antes de começar a contar a sala "vazia". */
export const JOIN_GRACE_MS = 30_000;

export type CallState = "ringing" | "active";
export type CallEndReason = "declined" | "canceled" | "missed" | "hangup" | "expired";

export interface DirectCall {
  id: string;
  callerId: string;
  calleeId: string;
  state: CallState;
  createdAt: number;
  answeredAt: number | null;
  /** Desde quando a sala está com menos de duas pessoas (só depois de atender). */
  loneSince: number | null;
}

/** O que o app recebe: a ligação do ponto de vista de quem pergunta. */
export interface CallView {
  id: string;
  state: CallState;
  /** "caller" = fui eu que liguei; "callee" = estão me ligando. */
  role: "caller" | "callee";
  room: string;
  createdAt: number;
  answeredAt: number | null;
  peer: { id: string; name: string; avatar: string | null; frame: string | null; badge: string | null };
}

export type CallError = "self" | "not-friends" | "offline" | "busy" | "not-found" | "forbidden" | "bad-state";

export type CallResult<T> = { ok: true; value: T } | { ok: false; error: CallError };

export interface CallEvents {
  /** A ligação mudou (nova, atendida) para estas pessoas. */
  update(view: CallView, forId: string): void;
  /** A ligação acabou. */
  ended(callId: string, reason: CallEndReason, forId: string, peerName: string): void;
  /** Encerra a sala do LiveKit (melhor esforço). */
  closeRoom(room: string): void;
}

function nameOf(db: DbStore, id: string): string {
  return db.get().users.find((u) => u.id === id)?.username ?? "Alguém";
}

export function createCallRegistry(db: DbStore, events: CallEvents, isOnline: (id: string) => boolean) {
  const calls = new Map<string, DirectCall>();

  function viewFor(call: DirectCall, forId: string): CallView {
    const peerId = call.callerId === forId ? call.calleeId : call.callerId;
    const who = { kind: "user" as const, subjectId: peerId };
    return {
      id: call.id,
      state: call.state,
      role: call.callerId === forId ? "caller" : "callee",
      room: callRoomName(call.id),
      createdAt: call.createdAt,
      answeredAt: call.answeredAt,
      peer: { id: peerId, name: nameOf(db, peerId), avatar: getAvatar(db, who), frame: getFrame(db, who), badge: getBadge(db, who) },
    };
  }

  function involving(subjectId: string): DirectCall | null {
    for (const call of calls.values()) if (call.callerId === subjectId || call.calleeId === subjectId) return call;
    return null;
  }

  function end(call: DirectCall, reason: CallEndReason): void {
    if (!calls.delete(call.id)) return;
    events.closeRoom(callRoomName(call.id));
    events.ended(call.id, reason, call.callerId, nameOf(db, call.calleeId));
    events.ended(call.id, reason, call.calleeId, nameOf(db, call.callerId));
  }

  return {
    /** A ligação em que a pessoa está (tocando ou em andamento), do ponto de vista dela. */
    current(subjectId: string): CallView | null {
      const call = involving(subjectId);
      return call ? viewFor(call, subjectId) : null;
    },

    /** Só para o token: a ligação, se a pessoa faz parte dela. */
    forToken(callId: string, subjectId: string): { call: DirectCall; room: string; peerId: string } | null {
      const call = calls.get(callId);
      if (!call || (call.callerId !== subjectId && call.calleeId !== subjectId)) return null;
      // Quem recebe só entra depois de atender; quem liga entra logo (fica esperando na sala enquanto toca).
      if (call.calleeId === subjectId && call.state !== "active") return null;
      return { call, room: callRoomName(call.id), peerId: call.callerId === subjectId ? call.calleeId : call.callerId };
    },

    invite(callerId: string, calleeId: string, now: number = Date.now()): CallResult<CallView> {
      if (callerId === calleeId) return { ok: false, error: "self" };
      const data = db.get();
      if (!data.users.some((u) => u.id === calleeId)) return { ok: false, error: "not-found" };
      if (!areFriends(db, callerId, calleeId) || hasBlocked(db, calleeId, callerId) || hasBlocked(db, callerId, calleeId)) {
        return { ok: false, error: "not-friends" };
      }
      if (involving(callerId) || involving(calleeId)) return { ok: false, error: "busy" };
      if (!isOnline(calleeId)) return { ok: false, error: "offline" };

      const call: DirectCall = { id: randomBytes(8).toString("hex"), callerId, calleeId, state: "ringing", createdAt: now, answeredAt: null, loneSince: null };
      calls.set(call.id, call);
      events.update(viewFor(call, calleeId), calleeId);
      return { ok: true, value: viewFor(call, callerId) };
    },

    /** Quem recebeu atende (accept) ou recusa. */
    answer(subjectId: string, callId: string, accept: boolean, now: number = Date.now()): CallResult<CallView | null> {
      const call = calls.get(callId);
      if (!call || call.calleeId !== subjectId) return { ok: false, error: "not-found" };
      if (call.state !== "ringing") return { ok: false, error: "bad-state" };
      if (!accept) {
        end(call, "declined");
        return { ok: true, value: null };
      }
      call.state = "active";
      call.answeredAt = now;
      events.update(viewFor(call, call.callerId), call.callerId);
      return { ok: true, value: viewFor(call, subjectId) };
    },

    /** Desligar: quem liga cancela enquanto toca; qualquer um desliga depois de atendida. */
    hangup(subjectId: string, callId: string): CallResult<true> {
      const call = calls.get(callId);
      if (!call || (call.callerId !== subjectId && call.calleeId !== subjectId)) return { ok: false, error: "not-found" };
      if (call.state === "ringing") {
        if (call.calleeId === subjectId) return { ok: false, error: "forbidden" }; // quem recebe recusa por `answer`
        end(call, "canceled");
      } else {
        end(call, "hangup");
      }
      return { ok: true, value: true };
    },

    /** Passa o relógio: encerra o que ficou sem resposta ou sem ninguém na sala. `occupancy` = quantas pessoas há em cada sala agora. */
    sweep(occupancy: Map<string, number> | null, now: number = Date.now()): void {
      for (const call of [...calls.values()]) {
        if (call.state === "ringing") {
          if (now - call.createdAt >= RING_MS) end(call, "missed");
          continue;
        }
        if (!occupancy || now - (call.answeredAt ?? now) < JOIN_GRACE_MS) continue;
        const people = occupancy.get(callRoomName(call.id)) ?? 0;
        if (people >= 2) {
          call.loneSince = null;
        } else {
          call.loneSince ??= now;
          if (now - call.loneSince >= LONE_MS) end(call, "expired");
        }
      }
    },

    /** Só para testes e diagnóstico. */
    size: () => calls.size,
    /** A pessoa saiu da conta ou ficou offline: encerra o que estiver tocando para ela. */
    dropRinging(subjectId: string): void {
      const call = involving(subjectId);
      if (call && call.state === "ringing") end(call, call.callerId === subjectId ? "canceled" : "declined");
    },
  };
}

export type CallRegistry = ReturnType<typeof createCallRegistry>;
