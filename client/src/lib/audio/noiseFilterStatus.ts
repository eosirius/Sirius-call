import { useSyncExternalStore } from "react";

/**
 * Situação do filtro de ruído avançado (RNNoise), para as Configurações mostrarem se ele
 * está funcionando. Um mini "store" para o filtro (que vive dentro da sala) e a janela de
 * Configurações (que pode estar em qualquer lugar) conversarem sem passar props.
 */
export type NoiseFilterState = "off" | "loading" | "active" | "error";

let state: NoiseFilterState = "off";
const listeners = new Set<() => void>();

export function setNoiseFilterState(next: NoiseFilterState): void {
  if (next === state) return;
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useNoiseFilterState(): NoiseFilterState {
  return useSyncExternalStore(subscribe, () => state);
}
