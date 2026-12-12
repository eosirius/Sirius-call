// Volume e "mutar para mim" de cada pessoa na chamada. Vale só para quem ouve (nada vai para o servidor) e fica salvo no
// navegador, por conta (o id vem antes do ponto na identidade do LiveKit), então vale em qualquer sala e canal.

import { useSyncExternalStore } from "react";

const KEY = "discord-lite:voice-prefs";
const MAX_ENTRIES = 200;

/** 0 = sem som, 1 = normal, 2 = o dobro (acima de 100% o app amplifica por conta própria; veja VoiceMixer). */
export const VOICE_MAX = 2;

export interface VoicePref {
  volume: number;
  muted: boolean;
}

export const DEFAULT_VOICE: VoicePref = { volume: 1, muted: false };

type Prefs = Readonly<Record<string, VoicePref>>;

/** O id da conta a partir da identidade do LiveKit ("<id>.<sufixo>"). */
export function accountIdOfIdentity(identity: string): string {
  return identity.split(".")[0];
}

function clampVolume(value: unknown): number {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 1;
  return Math.min(VOICE_MAX, Math.max(0, Math.round(n * 100) / 100));
}

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null) return {};
    const out: Record<string, VoicePref> = {};
    for (const [id, value] of Object.entries(data as Record<string, unknown>).slice(0, MAX_ENTRIES)) {
      if (typeof value !== "object" || value === null) continue;
      const v = value as Partial<VoicePref>;
      out[id] = { volume: clampVolume(v.volume), muted: v.muted === true };
    }
    return out;
  } catch {
    return {};
  }
}

let prefs: Prefs = load();
const listeners = new Set<() => void>();

function save(next: Prefs): void {
  prefs = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Navegador sem armazenamento: vale só nesta sessão.
  }
  listeners.forEach((fn) => fn());
}

function isDefault(p: VoicePref): boolean {
  return p.volume === DEFAULT_VOICE.volume && !p.muted;
}

export function getVoicePref(accountId: string): VoicePref {
  return prefs[accountId] ?? DEFAULT_VOICE;
}

/** Muda o volume e/ou o "mutar para mim" de uma pessoa. Voltar ao padrão apaga o registro. */
export function setVoicePref(accountId: string, patch: Partial<VoicePref>): void {
  const current = getVoicePref(accountId);
  const next: VoicePref = {
    volume: patch.volume === undefined ? current.volume : clampVolume(patch.volume),
    muted: patch.muted ?? current.muted,
  };
  const rest = { ...prefs };
  if (isDefault(next)) delete rest[accountId];
  else rest[accountId] = next;
  // Passou do limite: descarta os registros mais antigos (os primeiros do objeto).
  const keys = Object.keys(rest);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) delete rest[old];
  save(rest);
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** As escolhas de todo mundo (para quem aplica na chamada). */
export function useAllVoicePrefs(): Prefs {
  return useSyncExternalStore(subscribe, () => prefs);
}

/** As escolhas de uma pessoa. */
export function useVoicePref(accountId: string): VoicePref {
  return useSyncExternalStore(subscribe, () => getVoicePref(accountId));
}
