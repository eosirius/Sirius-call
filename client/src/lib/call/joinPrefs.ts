import { useSyncExternalStore } from "react";

// Como entrar na chamada: com o microfone desligado (só neste navegador). Chave com o prefixo de sempre.
// Vale só ao ENTRAR: mudar a opção durante a chamada não liga nem desliga o microfone de quem já está nela.
const KEY = "discord-lite:join-muted";

/** Lê o que foi guardado: só `true` (texto "1") liga; qualquer outra coisa é o padrão (entrar falando). */
export function parseJoinMuted(raw: unknown): boolean {
  return raw === "1";
}

/** O microfone abre sozinho ao entrar? Não num palco (quem fala liga na hora certa) e não se a pessoa pediu para entrar mudo. */
export function opensMicOnJoin(stageRole: string | undefined, joinMuted: boolean): boolean {
  return stageRole === undefined && !joinMuted;
}

function load(): boolean {
  try {
    return parseJoinMuted(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

let current = load();
const listeners = new Set<() => void>();

export function joinMutedSnapshot(): boolean {
  return current;
}

export function saveJoinMuted(value: boolean): void {
  current = value;
  try {
    if (value) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Sem armazenamento: vale só nesta sessão.
  }
  listeners.forEach((listener) => listener());
}

export function useJoinMuted(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    joinMutedSnapshot,
    () => false
  );
}
