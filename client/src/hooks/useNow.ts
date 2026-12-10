import { useSyncExternalStore } from "react";

// Um relógio só para o app inteiro: um único setInterval de 1 s, não importa quantos cronômetros estejam na tela.
// Com a aba escondida ele não redesenha nada; ao voltar, atualiza na hora.
const listeners = new Set<() => void>();
let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  now = Date.now();
  listeners.forEach((listener) => listener());
}

function onVisibility() {
  if (!document.hidden) tick();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    now = Date.now();
    timer = setInterval(() => {
      if (!document.hidden) tick();
    }, 1000);
    document.addEventListener("visibilitychange", onVisibility);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}

/** A hora de agora (ms), atualizada a cada segundo. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, () => now);
}
