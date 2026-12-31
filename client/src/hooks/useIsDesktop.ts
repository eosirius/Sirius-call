import { useSyncExternalStore } from "react";

/** Largura mínima do layout de computador (igual ao `md:` do Tailwind). Abaixo disso é o layout do celular. */
export const DESKTOP_MIN_WIDTH = 768;
const QUERY = `(min-width: ${DESKTOP_MIN_WIDTH}px)`;

function subscribe(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function snapshot(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(QUERY).matches : true;
}

/** true no layout de computador (a partir de `md`), false no celular. Atualiza ao girar ou redimensionar a janela. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
