import { useSyncExternalStore } from "react";
import { isBoardId } from "./catalog";

// Os últimos sons que EU soltei, para tocar de novo com um toque (só neste navegador). Chave com o prefixo de sempre.
const KEY = "discord-lite:soundboard-recent";
export const RECENT_MAX = 4;

/** O som que acabei de tocar vai para a frente; repetido não duplica; guarda só os últimos `max`. */
export function rememberSound(list: readonly string[], id: string, max: number = RECENT_MAX): string[] {
  return [id, ...list.filter((other) => other !== id)].slice(0, max);
}

/** Lê o que foi guardado: só texto, só ids que ainda existem, sem repetir, no máximo `max`. */
export function parseRecent(raw: unknown, isValid: (id: string) => boolean, max: number = RECENT_MAX): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !isValid(item) || out.includes(item)) continue;
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/** O que mostrar: os recentes que ainda posso tocar (um som de conquista trancado não aparece). */
export function usableRecent(list: readonly string[], canUse: (id: string) => boolean): string[] {
  return list.filter(canUse);
}

function load(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseRecent(JSON.parse(raw), isBoardId) : [];
  } catch {
    return [];
  }
}

let current: readonly string[] = load();
const listeners = new Set<() => void>();

export function recentSnapshot(): readonly string[] {
  return current;
}

export function noteSoundPlayed(id: string): void {
  if (!isBoardId(id)) return;
  current = rememberSound(current, id);
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Sem armazenamento: só não lembramos.
  }
  listeners.forEach((listener) => listener());
}

export function useRecentSounds(): readonly string[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    recentSnapshot
  );
}
