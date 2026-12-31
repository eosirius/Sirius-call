/**
 * Convites para a chamada ("Mara te chamou para #geral"): chegam ao vivo pelo evento SSE `call-ping`. Ficam só na memória desta
 * aba (somem sozinhos depois de um tempo); o aviso com o app fechado é o push do servidor.
 */
import { useSyncExternalStore } from "react";

export interface CallPing {
  /** Um convite por pessoa e canal: chamar de novo no mesmo canal só atualiza o aviso. */
  id: string;
  groupId: string;
  groupName: string;
  channelId: string;
  channelName: string;
  fromId: string;
  fromName: string;
  at: number;
}

/** Quanto tempo o convite fica na tela. */
export const PING_TTL_MS = 45_000;
/** Quantos convites ao mesmo tempo (os mais antigos saem). */
export const MAX_PINGS = 3;

function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.slice(0, max) : null;
}

/** Valida o que veio do servidor. Qualquer campo estranho = ignora o aviso inteiro. */
export function parseCallPing(data: unknown, now: number = Date.now()): CallPing | null {
  if (typeof data !== "object" || data === null) return null;
  const d = data as Record<string, unknown>;
  const groupId = text(d.groupId, 64);
  const channelId = text(d.channelId, 64);
  const fromId = text(d.fromId, 64);
  const fromName = text(d.fromName, 64);
  const groupName = text(d.groupName, 64);
  const channelName = text(d.channelName, 64);
  if (!groupId || !channelId || !fromId || !fromName || !groupName || !channelName) return null;
  return { id: `${channelId}:${fromId}`, groupId, groupName, channelId, channelName, fromId, fromName, at: now };
}

let pings: readonly CallPing[] = [];
const listeners = new Set<() => void>();
function emit(): void {
  for (const fn of [...listeners]) fn();
}

export function receiveCallPing(ping: CallPing): void {
  pings = [...pings.filter((p) => p.id !== ping.id), ping].slice(-MAX_PINGS);
  emit();
}

export function dismissCallPing(id: string): void {
  if (!pings.some((p) => p.id === id)) return;
  pings = pings.filter((p) => p.id !== id);
  emit();
}

/** Tira os convites vencidos. Devolve true se algo saiu. */
export function expireCallPings(now: number = Date.now()): boolean {
  const alive = pings.filter((p) => now - p.at < PING_TTL_MS);
  if (alive.length === pings.length) return false;
  pings = alive;
  emit();
  return true;
}

export function clearCallPings(): void {
  if (pings.length === 0) return;
  pings = [];
  emit();
}

export function getCallPings(): readonly CallPing[] {
  return pings;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useCallPings(): readonly CallPing[] {
  return useSyncExternalStore(subscribe, getCallPings, getCallPings);
}

/** O que o botão "Entrar" do convite pede ao app (o `AppFrame` atende). */
export const JOIN_CHANNEL_EVENT = "sirius:join-channel";
export interface JoinChannelRequest {
  groupId: string;
  channelId: string;
}
