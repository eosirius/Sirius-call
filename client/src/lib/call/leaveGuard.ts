import { useSyncExternalStore } from "react";

// "Avisar antes de fechar a aba durante uma chamada": o navegador pergunta se a pessoa quer mesmo sair (um fechar sem querer derruba a
// chamada para todo mundo ouvir o corte). Ligado por padrão; só vale no navegador. Os apps de computador e do Android não usam isso
// (lá o aviso do navegador pode travar o fechamento da janela). Chave com o prefixo de sempre.
const KEY = "discord-lite:confirm-leave";

/** Só o texto "0" desliga; qualquer outra coisa (inclusive nada) é o padrão: avisar. */
export function parseConfirmLeave(raw: unknown): boolean {
  return raw !== "0";
}

/** Instalar o aviso do navegador agora? Só no navegador comum e só se a pessoa não desligou. */
export function shouldGuardUnload(enabled: boolean, inAppShell: boolean): boolean {
  return enabled && !inAppShell;
}

function load(): boolean {
  try {
    return parseConfirmLeave(localStorage.getItem(KEY));
  } catch {
    return true;
  }
}

let current = load();
const listeners = new Set<() => void>();

export function confirmLeaveSnapshot(): boolean {
  return current;
}

export function saveConfirmLeave(value: boolean): void {
  current = value;
  try {
    if (value) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "0");
  } catch {
    // Sem armazenamento: vale só nesta sessão.
  }
  listeners.forEach((listener) => listener());
}

export function useConfirmLeave(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    confirmLeaveSnapshot,
    () => true
  );
}

/** O que o navegador precisa para mostrar o aviso de "sair desta página?". */
export function blockUnload(event: { preventDefault: () => void; returnValue?: unknown }): void {
  event.preventDefault();
  event.returnValue = "";
}
