import { useSyncExternalStore } from "react";

// "Como enviar a mensagem": "enter" (padrão: Enter envia, Shift+Enter quebra a linha) ou "ctrl" (Ctrl/Cmd+Enter envia e o Enter
// quebra a linha: bom no celular, onde o Enter do teclado é para pular linha). Só neste aparelho. Chave com o prefixo de sempre.
export type SendMode = "enter" | "ctrl";

export const SEND_MODE_KEY = "discord-lite:send-mode";

/** Só o texto "ctrl" liga o outro modo; qualquer outra coisa (inclusive nada) é o padrão. */
export function parseSendMode(raw: unknown): SendMode {
  return raw === "ctrl" ? "ctrl" : "enter";
}

export interface EnterKey {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  isComposing?: boolean;
}

/** Esta tecla envia a mensagem? Durante a composição (acentos, japonês...) o Enter só confirma o texto. */
export function sendsMessage(e: EnterKey, mode: SendMode): boolean {
  if (e.key !== "Enter" || e.isComposing) return false;
  if (mode === "ctrl") return (e.ctrlKey || e.metaKey) && !e.shiftKey;
  return !e.shiftKey;
}

/** O texto do botão enviar e das dicas. */
export function sendHint(mode: SendMode, isMac: boolean): string {
  return mode === "ctrl" ? `Enviar (${isMac ? "Cmd" : "Ctrl"}+Enter)` : "Enviar (Enter)";
}

function load(): SendMode {
  try {
    return parseSendMode(localStorage.getItem(SEND_MODE_KEY));
  } catch {
    return "enter";
  }
}

let current = load();
const listeners = new Set<() => void>();

export function sendModeSnapshot(): SendMode {
  return current;
}

export function saveSendMode(mode: SendMode): void {
  current = mode;
  try {
    if (mode === "ctrl") localStorage.setItem(SEND_MODE_KEY, "ctrl");
    else localStorage.removeItem(SEND_MODE_KEY);
  } catch {
    // Sem armazenamento: vale só nesta sessão.
  }
  listeners.forEach((listener) => listener());
}

export function useSendMode(): SendMode {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    sendModeSnapshot,
    () => "enter"
  );
}
