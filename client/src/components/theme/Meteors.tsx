import type { CSSProperties } from "react";

// A chuva de meteoros do tema Azul: riscos finos de luz azul-clara e branca que cruzam o fundo em diagonal. Cada risco é
// um <span> que só mexe com transform e opacity (nada de filtro), aparece por pouco mais de um segundo e some; o resto do
// ciclo ele fica invisível, então no total há poucos riscos ao mesmo tempo. A animação usa `.sky-anim`, que o modo
// desempenho, "menos movimento" nas configurações e o sistema (prefers-reduced-motion) desligam. Veja styles/index.css.

interface Meteor {
  /** Onde o risco nasce (% da largura e da altura da área). */
  left: number;
  top: number;
  /** Inclinação da queda, em graus (0 = horizontal, 90 = reto para baixo). */
  angle: number;
  /** Comprimento da cauda (px). */
  len: number;
  /** Duração do ciclo e atraso inicial (s). O atraso negativo faz alguns já estarem a meio caminho ao abrir. */
  dur: number;
  delay: number;
}

/** Fundo do app: 10 riscos espalhados, com ciclos de durações diferentes para nunca caírem juntos. */
const FIELD: Meteor[] = [
  { left: 4, top: 6, angle: 32, len: 150, dur: 9.5, delay: -1.2 },
  { left: 30, top: -4, angle: 38, len: 120, dur: 12, delay: -7 },
  { left: 58, top: 2, angle: 30, len: 180, dur: 10.5, delay: -4 },
  { left: 80, top: 10, angle: 36, len: 130, dur: 13, delay: -9.5 },
  { left: 12, top: 38, angle: 28, len: 110, dur: 11, delay: -2.5 },
  { left: 46, top: 30, angle: 34, len: 160, dur: 14, delay: -11 },
  { left: 70, top: 44, angle: 40, len: 100, dur: 9, delay: -6 },
  { left: 90, top: 28, angle: 33, len: 140, dur: 12.5, delay: -3.4 },
  { left: 22, top: 62, angle: 31, len: 120, dur: 10, delay: -8.2 },
  { left: 62, top: 66, angle: 37, len: 90, dur: 11.5, delay: -5.2 },
];

/** Prévia nas Configurações (cartão de 140px de altura): menos riscos, menores e mais frequentes para dar para ver. */
const MINI: Meteor[] = [
  { left: 6, top: 4, angle: 32, len: 34, dur: 4.2, delay: -0.6 },
  { left: 38, top: -4, angle: 36, len: 28, dur: 5.4, delay: -3.1 },
  { left: 64, top: 8, angle: 30, len: 40, dur: 4.8, delay: -2 },
  { left: 18, top: 48, angle: 34, len: 30, dur: 5, delay: -4 },
  { left: 78, top: 42, angle: 38, len: 26, dur: 4.5, delay: -1.4 },
];

interface MeteorsProps {
  /** Versão pequena, para a prévia do tema. */
  mini?: boolean;
}

export default function Meteors({ mini = false }: MeteorsProps) {
  const list = mini ? MINI : FIELD;
  return (
    <div className={`sky-meteors${mini ? " sky-meteors-mini" : ""}`} aria-hidden="true">
      {list.map((m, i) => (
        <span
          key={i}
          className={`sky-meteor sky-anim${mini ? " sky-preview" : ""}`}
          style={
            {
              left: `${m.left}%`,
              top: `${m.top}%`,
              "--angle": `${m.angle}deg`,
              "--len": `${m.len}px`,
              animationDuration: `${m.dur}s`,
              animationDelay: `${m.delay}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
