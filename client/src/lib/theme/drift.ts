import type { CSSProperties } from "react";

/**
 * Parâmetros de uma nuvem de gás à deriva (classe `.sky-cloud`, styles/index.css): quanto ela anda (nas unidades do
 * desenho SVG), quanto cresce, e a duração e o atraso do vai e vem em segundos.
 */
export function drift(dx: number, dy: number, scale: number, dur: number, delay = 0): CSSProperties {
  return { "--dx": `${dx}px`, "--dy": `${dy}px`, "--sc": scale, animationDuration: `${dur}s`, animationDelay: `${delay}s` } as CSSProperties;
}
