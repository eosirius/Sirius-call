import { useSyncExternalStore } from "react";
import { DEFAULT_PREFS, type NotifyPrefs } from "./levels";

// As preferências de aviso da conta, num lugar só: o chat (som e contagem), as Configurações e o aviso com o app fechado
// leem daqui. O servidor é quem guarda; isto é só a cópia desta aba.

let current: NotifyPrefs = DEFAULT_PREFS;
const listeners = new Set<() => void>();

export function getNotifyPrefs(): NotifyPrefs {
  return current;
}

export function setNotifyPrefs(next: NotifyPrefs): void {
  current = next;
  for (const fn of [...listeners]) fn();
}

export function resetNotifyPrefs(): void {
  setNotifyPrefs(DEFAULT_PREFS);
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useNotifyPrefs(): NotifyPrefs {
  return useSyncExternalStore(subscribe, getNotifyPrefs, getNotifyPrefs);
}

/** Escuta mudanças fora do React (o chat usa para recalcular a contagem de não lidas). */
export function onNotifyPrefsChange(fn: () => void): () => void {
  return subscribe(fn);
}
