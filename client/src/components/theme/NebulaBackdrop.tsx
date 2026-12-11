import { useMemo } from "react";
import { drift } from "../../lib/theme/drift";
import { makeStars } from "../../lib/theme/stars";

// O fundo especial do tema Nebulosa: nuvens de gás rosa e magenta, pilares de poeira escura com a ponta acesa e
// estrelas nascendo. SVG só com gradientes (sem filtros de desfoque), cores próprias do desenho. As nuvens de gás derivam
// devagar (só transform e opacity, classe `.sky-anim`, que o modo desempenho e "menos movimento" desligam).

/** Os pilares ficam no quadro 1200x700; o grupo é puxado para a esquerda para aparecer também no celular em pé. */
const PILLARS = [
  "M850 700 C856 560 862 470 872 410 C878 372 892 340 906 332 C920 340 930 372 934 410 C944 470 952 560 962 700 Z",
  "M950 700 C958 600 968 540 982 500 C990 478 1004 462 1016 466 C1030 474 1038 500 1042 530 C1050 590 1062 640 1072 700 Z",
  "M780 700 C786 640 796 590 810 560 C818 542 830 536 840 544 C850 556 852 590 856 630 L862 700 Z",
];
const TIPS = [
  { x: 906, y: 332 },
  { x: 1016, y: 466 },
  { x: 840, y: 544 },
];

export default function NebulaBackdrop() {
  const stars = useMemo(() => makeStars(190, 1200, 700, 55), []);

  return (
    <svg viewBox="0 0 1200 700" className="theme-backdrop-full" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="nb-pink" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ff4fa3" stopOpacity="0.34" />
          <stop offset="0.55" stopColor="#d946ef" stopOpacity="0.13" />
          <stop offset="1" stopColor="#d946ef" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nb-violet" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#c026d3" stopOpacity="0.3" />
          <stop offset="0.55" stopColor="#7e22ce" stopOpacity="0.12" />
          <stop offset="1" stopColor="#7e22ce" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nb-red" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#e11d48" stopOpacity="0.28" />
          <stop offset="0.6" stopColor="#be185d" stopOpacity="0.1" />
          <stop offset="1" stopColor="#be185d" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nb-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffd0e8" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ffd0e8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nb-pillar-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ff6fb5" stopOpacity="0.42" />
          <stop offset="0.6" stopColor="#d946ef" stopOpacity="0.14" />
          <stop offset="1" stopColor="#d946ef" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nb-pillar" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b0a26" />
          <stop offset="1" stopColor="#12030c" />
        </linearGradient>
        <linearGradient id="nb-rim" gradientUnits="userSpaceOnUse" x1="0" y1="330" x2="0" y2="700">
          <stop offset="0" stopColor="#ff9fd0" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#ff4fa3" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ff4fa3" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* nuvens de gás */}
      <g className="sky-cloud sky-anim" style={drift(90, 30, 1.1, 26)}>
        <ellipse cx="380" cy="230" rx="500" ry="270" fill="url(#nb-pink)" transform="rotate(-18 380 230)" />
      </g>
      <g className="sky-cloud sky-anim" style={drift(-80, 40, 1.12, 32, -9)}>
        <ellipse cx="880" cy="290" rx="440" ry="240" fill="url(#nb-violet)" transform="rotate(20 880 290)" />
      </g>
      <g className="sky-cloud sky-anim" style={drift(70, -35, 1.08, 29, -14)}>
        <ellipse cx="620" cy="520" rx="540" ry="210" fill="url(#nb-red)" transform="rotate(-8 620 520)" />
      </g>
      <g className="sky-cloud sky-anim" style={drift(-60, 24, 1.2, 21, -5)}>
        <ellipse cx="560" cy="330" rx="240" ry="130" fill="url(#nb-glow)" transform="rotate(-12 560 330)" />
      </g>
      {/* duas faixas finas de gás que cruzam o céu bem devagar */}
      <g className="sky-cloud sky-anim" style={drift(260, 40, 1.05, 48, -20)}>
        <ellipse cx="200" cy="420" rx="320" ry="80" fill="url(#nb-pink)" transform="rotate(-24 200 420)" />
      </g>
      <g className="sky-cloud sky-anim" style={drift(-240, -30, 1.05, 54, -33)}>
        <ellipse cx="1000" cy="160" rx="300" ry="70" fill="url(#nb-violet)" transform="rotate(16 1000 160)" />
      </g>

      <g fill="#ffe3f1">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o * 0.8} />
        ))}
      </g>

      {/* o brilho do gás atrás dos pilares, para eles aparecerem como silhuetas escuras */}
      <ellipse cx="640" cy="500" rx="300" ry="210" fill="url(#nb-pillar-glow)" />

      {/* pilares de poeira, com a luz das estrelas novas na borda */}
      <g transform="translate(-290 0)">
        <g fill="url(#nb-pillar)" opacity="0.92">
          {PILLARS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
        <g fill="none" stroke="url(#nb-rim)" strokeWidth="1.6" strokeLinejoin="round">
          {PILLARS.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
        <g>
          {TIPS.map((t, i) => (
            <g key={i}>
              <circle cx={t.x} cy={t.y} r="16" fill="#ff9fd0" opacity="0.16" />
              <circle cx={t.x} cy={t.y} r="3.2" fill="#fff" />
            </g>
          ))}
        </g>
      </g>

      {/* algumas estrelas mais brilhantes, com brilho em cruz */}
      <g stroke="#ffe3f1" strokeWidth="1" strokeLinecap="round" opacity="0.8">
        <path d="M210 150h24M222 138v24" />
        <path d="M1040 120h20M1050 110v20" />
        <path d="M130 520h18M139 511v18" />
        <path d="M960 380h22M971 369v22" />
      </g>
    </svg>
  );
}
