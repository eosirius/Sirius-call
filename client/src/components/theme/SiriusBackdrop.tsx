import { useMemo } from "react";
import { makeStars } from "../../lib/theme/stars";
import Meteors from "./Meteors";

// O fundo especial do tema Azul: Sirius, a estrela mais brilhante do céu, com seus raios, a companheira Sirius B em
// órbita e a constelação do Cão Maior ao redor. SVG parado (sem animação), cores próprias do desenho.

/** Posições (no quadro 1200x700) das estrelas do Cão Maior, em ordem de desenho das linhas. */
const SIRIUS = { x: 720, y: 300 };
const MIRZAM = { x: 845, y: 330 };
const MULIPHEIN = { x: 617, y: 274 };
const WEZEN = { x: 587, y: 533 };
const ADHARA = { x: 643, y: 595 };
const ALUDRA = { x: 498, y: 603 };
const FURUD = { x: 861, y: 620 };

const LINES: [{ x: number; y: number }, { x: number; y: number }][] = [
  [SIRIUS, MIRZAM],
  [SIRIUS, MULIPHEIN],
  [MULIPHEIN, WEZEN],
  [WEZEN, ADHARA],
  [WEZEN, ALUDRA],
  [ADHARA, FURUD],
];
const DOTS = [
  { ...MIRZAM, r: 3.2 },
  { ...MULIPHEIN, r: 3 },
  { ...WEZEN, r: 3.6 },
  { ...ADHARA, r: 3.8 },
  { ...ALUDRA, r: 3 },
  { ...FURUD, r: 2.8 },
];

export default function SiriusBackdrop() {
  const stars = useMemo(() => makeStars(170, 1200, 700, 33), []);
  const { x, y } = SIRIUS;

  return (
    <>
    <svg viewBox="0 0 1200 700" className="theme-backdrop-full" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="sr-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#e0f2fe" stopOpacity="0.5" />
          <stop offset="0.18" stopColor="#7dd3fc" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#38bdf8" stopOpacity="0.1" />
          <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="sr-core" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#e0f2fe" stopOpacity="0.9" />
          <stop offset="1" stopColor="#7dd3fc" stopOpacity="0" />
        </radialGradient>
        {/* raio vertical e horizontal: afinam e somem nas pontas */}
        <linearGradient id="sr-ray-v" gradientUnits="userSpaceOnUse" x1="0" y1={y - 300} x2="0" y2={y + 300}>
          <stop offset="0" stopColor="#bae6fd" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#bae6fd" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sr-ray-h" gradientUnits="userSpaceOnUse" x1={x - 340} y1="0" x2={x + 340} y2="0">
          <stop offset="0" stopColor="#bae6fd" stopOpacity="0" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#bae6fd" stopOpacity="0" />
        </linearGradient>
      </defs>

      <g fill="#e0f2fe">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o * 0.75} />
        ))}
      </g>

      {/* a constelação do Cão Maior */}
      <g stroke="#bae6fd" strokeWidth="1" strokeLinecap="round" opacity="0.32" fill="none">
        {LINES.map(([a, b], i) => (
          <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
        ))}
      </g>
      <g fill="#e0f2fe">
        {DOTS.map((d, i) => (
          <g key={i}>
            <circle cx={d.x} cy={d.y} r={d.r * 3.2} opacity="0.12" />
            <circle cx={d.x} cy={d.y} r={d.r} opacity="0.95" />
          </g>
        ))}
      </g>

      {/* Sirius: halo, raios em cruz (longos) e em X (curtos), núcleo branco */}
      <circle cx={x} cy={y} r="300" fill="url(#sr-halo)" />
      <path d={`M${x} ${y - 300} L${x + 6} ${y} L${x} ${y + 300} L${x - 6} ${y} Z`} fill="url(#sr-ray-v)" />
      <path d={`M${x - 340} ${y} L${x} ${y - 6} L${x + 340} ${y} L${x} ${y + 6} Z`} fill="url(#sr-ray-h)" />
      <g transform={`rotate(45 ${x} ${y})`} opacity="0.55">
        <path d={`M${x} ${y - 150} L${x + 3.5} ${y} L${x} ${y + 150} L${x - 3.5} ${y} Z`} fill="url(#sr-ray-v)" />
        <path d={`M${x - 150} ${y} L${x} ${y - 3.5} L${x + 150} ${y} L${x} ${y + 3.5} Z`} fill="url(#sr-ray-h)" />
      </g>
      <circle cx={x} cy={y} r="34" fill="url(#sr-core)" />
      <circle cx={x} cy={y} r="7" fill="#fff" />

      {/* Sirius B, a anã branca que gira em volta de Sirius A */}
      <ellipse cx={x} cy={y} rx="170" ry="62" fill="none" stroke="#e0f2fe" strokeWidth="1" strokeDasharray="3 9" opacity="0.3" transform={`rotate(-22 ${x} ${y})`} />
      <g transform={`rotate(-22 ${x} ${y})`}>
        <circle cx={x + 170} cy={y} r="9" fill="#bae6fd" opacity="0.18" />
        <circle cx={x + 170} cy={y} r="3" fill="#fff" />
      </g>
    </svg>
    <Meteors />
    </>
  );
}
