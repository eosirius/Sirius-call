import { useSyncExternalStore } from "react";

// "Silenciar os avisos enquanto eu transmito a tela": o som de mensagem nova, o som de conquista e os avisos nativos do app de
// computador não tocam enquanto você compartilha (senão o "plim" vai junto com o áudio da transmissão e todo mundo ouve).
// Ligado por padrão. Só vale neste aparelho. Chave com o prefixo de sempre.
const KEY = "discord-lite:quiet-while-sharing";

/** Só o texto "0" desliga; qualquer outra coisa (inclusive nada) é o padrão: silenciar. */
export function parseQuietWhileSharing(raw: unknown): boolean {
  return raw !== "0";
}

/** Os avisos ficam em silêncio agora? Só quando está transmitindo E a pessoa não desligou a opção. */
export function silencedBySharing(sharing: boolean, enabled: boolean): boolean {
  return sharing && enabled;
}

function load(): boolean {
  try {
    return parseQuietWhileSharing(localStorage.getItem(KEY));
  } catch {
    return true;
  }
}

let current = load();
const listeners = new Set<() => void>();

export function quietWhileSharingSnapshot(): boolean {
  return current;
}

export function saveQuietWhileSharing(value: boolean): void {
  current = value;
  try {
    if (value) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "0");
  } catch {
    // Sem armazenamento: vale só nesta sessão.
  }
  listeners.forEach((listener) => listener());
}

export function useQuietWhileSharing(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    quietWhileSharingSnapshot,
    () => true
  );
}
