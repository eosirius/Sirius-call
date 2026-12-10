import type { ReactNode } from "react";
import type { BadgeId } from "./catalog";

// Os ícones dos selos: SVG pequeno de 16x16, só traço e preenchimento (usa a cor do texto, `currentColor`).

const GLYPHS: Record<BadgeId, ReactNode> = {
  // Microfone com ondas.
  bg_voz: (
    <>
      <rect x="6" y="1.5" width="4" height="8" rx="2" fill="currentColor" />
      <path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5M5.5 14.5h5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </>
  ),
  // Antena transmitindo.
  bg_live: (
    <>
      <circle cx="8" cy="8" r="1.8" fill="currentColor" />
      <path d="M4.8 4.8a4.6 4.6 0 0 0 0 6.4M11.2 4.8a4.6 4.6 0 0 1 0 6.4M2.7 2.7a7.6 7.6 0 0 0 0 10.6M13.3 2.7a7.6 7.6 0 0 1 0 10.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </>
  ),
  // Olho.
  bg_watch: (
    <>
      <path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="8" cy="8" r="2.2" fill="currentColor" />
    </>
  ),
  // Balão de conversa.
  bg_chat: (
    <path d="M2.5 3h11a1 1 0 0 1 1 1v6.2a1 1 0 0 1-1 1H8L4.6 14v-2.8H2.5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" fill="currentColor" />
  ),
  // Lua crescente.
  bg_dias: <path d="M11.6 2.2A6.2 6.2 0 1 0 13.8 11a5 5 0 0 1-2.2-8.8Z" fill="currentColor" />,
  // Estrela de 4 pontas.
  bg_pioneiro: <path d="M8 1 9.6 6.4 15 8 9.6 9.6 8 15 6.4 9.6 1 8 6.4 6.4Z" fill="currentColor" />,
};

export function BadgeGlyph({ id, className = "h-4 w-4" }: { id: BadgeId; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={className}>
      {GLYPHS[id]}
    </svg>
  );
}
