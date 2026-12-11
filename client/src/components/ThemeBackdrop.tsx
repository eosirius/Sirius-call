import { useMemo } from "react";
import { useSettings } from "../hooks/useSettings";

// O fundo do tema Escuro: um buraco negro ou a Via Láctea, desenhados em SVG (nada de imagem para baixar).
// Fica parado atrás do app inteiro (position: fixed, sem animação), então não pesa durante as chamadas, e os painéis
// translúcidos deixam ele aparecer. Nos outros temas este componente não desenha nada.

/** Gerador de números repetível: as estrelas ficam sempre nos mesmos lugares. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

interface Star {
  x: number;
  y: number;
  r: number;
  o: number;
}

function makeStars(count: number, width: number, height: number, seed: number, band?: { angle: number; spread: number }): Star[] {
  const rand = seeded(seed);
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    let x = rand() * width;
    let y = rand() * height;
    if (band && rand() < 0.7) {
      // Concentra as estrelas ao longo da faixa da galáxia (distribuição quase gaussiana).
      const along = (rand() - 0.5) * width * 1.5;
      const across = (rand() + rand() + rand() - 1.5) * band.spread;
      const rad = (band.angle * Math.PI) / 180;
      x = width / 2 + along * Math.cos(rad) - across * Math.sin(rad);
      y = height / 2 + along * Math.sin(rad) + across * Math.cos(rad);
    }
    stars.push({ x, y, r: 0.5 + rand() * rand() * 1.8, o: 0.25 + rand() * 0.75 });
  }
  return stars;
}

function BlackHole() {
  const stars = useMemo(() => makeStars(150, 1200, 700, 7), []);
  const tilt = "rotate(-14 600 330)";
  const ring = { cx: 600, cy: 330, rx: 520, ry: 92 };
  return (
    <svg viewBox="0 0 1200 700" className="theme-backdrop-hole" preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="bh-halo" cx="50%" cy="47%" r="50%">
          <stop offset="0.3" stopColor="#9d97d6" stopOpacity="0.22" />
          <stop offset="0.6" stopColor="#6d66a8" stopOpacity="0.08" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="bh-disk" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8d86b8" stopOpacity="0" />
          <stop offset="0.2" stopColor="#8d86b8" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#ffffff" />
          <stop offset="0.8" stopColor="#8d86b8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#8d86b8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="bh-arch" gradientUnits="userSpaceOnUse" x1="0" y1="116" x2="0" y2="330">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.7" stopColor="#ffffff" stopOpacity="0.7" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id="bh-lower">
          <rect x="0" y="330" width="1200" height="400" />
        </clipPath>
      </defs>
      <ellipse cx="600" cy="330" rx="560" ry="330" fill="url(#bh-halo)" />
      <g fill="#fff">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o * 0.8} />
        ))}
      </g>
      {/* disco de acreção, a parte de trás (ele "dobra" por cima do buraco) */}
      <g transform={tilt} fill="none">
        <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="58" opacity="0.1" />
        <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="30" opacity="0.18" />
        <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="12" opacity="0.45" />
        <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="4" />
        <ellipse cx="600" cy="330" rx="565" ry="104" stroke="#b9b4e0" strokeWidth="1.200" strokeDasharray="60 28 150 70" opacity="0.4" />
        <ellipse cx="600" cy="330" rx="480" ry="82" stroke="#fff" strokeWidth="1" strokeDasharray="30 50 90 40" opacity="0.35" />
      </g>
      {/* a luz do disco, curvada pela gravidade, passando por cima do buraco e dando a volta nele */}
      <g fill="none">
        <path d="M376 330A224 214 0 0 1 824 330" stroke="url(#bh-arch)" strokeWidth="26" opacity="0.07" />
        <path d="M376 330A224 214 0 0 1 824 330" stroke="url(#bh-arch)" strokeWidth="10" opacity="0.3" />
        <path d="M376 330A224 214 0 0 1 824 330" stroke="url(#bh-arch)" strokeWidth="2.500" opacity="0.75" />
        <circle cx="600" cy="330" r="186" stroke="#bdb8e6" strokeWidth="30" opacity="0.08" />
        <circle cx="600" cy="330" r="186" stroke="#dcd8f6" strokeWidth="11" opacity="0.28" />
        <circle cx="600" cy="330" r="186" stroke="#fff" strokeWidth="3" opacity="0.9" />
      </g>
      {/* o buraco negro */}
      <circle cx="600" cy="330" r="180" fill="#000" />
      {/* disco de acreção, a parte da frente (passa por baixo do buraco) */}
      <g transform={tilt} fill="none">
        <g clipPath="url(#bh-lower)">
          <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="64" opacity="0.14" />
          <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="34" opacity="0.32" />
          <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="14" opacity="0.8" />
          <ellipse {...ring} stroke="url(#bh-disk)" strokeWidth="3.500" />
        </g>
      </g>
    </svg>
  );
}

function Galaxy() {
  const stars = useMemo(() => makeStars(520, 1600, 900, 21, { angle: -28, spread: 170 }), []);
  return (
    <svg viewBox="0 0 1600 900" className="theme-backdrop-galaxy" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="mw-band" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8e86d0" stopOpacity="0" />
          <stop offset="0.35" stopColor="#a9a2e6" stopOpacity="0.1" />
          <stop offset="0.5" stopColor="#e4e0ff" stopOpacity="0.3" />
          <stop offset="0.65" stopColor="#a9a2e6" stopOpacity="0.1" />
          <stop offset="1" stopColor="#8e86d0" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="mw-core" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#f2efff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#f2efff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform="rotate(-28 800 450)">
        <rect x="-300" y="230" width="2200" height="440" fill="url(#mw-band)" />
        <ellipse cx="800" cy="450" rx="620" ry="90" fill="url(#mw-core)" />
        <rect x="-300" y="330" width="2200" height="240" fill="url(#mw-band)" opacity="0.8" />
      </g>
      <g fill="#fff">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o} />
        ))}
      </g>
      {/* algumas estrelas mais brilhantes, com brilho em cruz */}
      <g stroke="#fff" strokeWidth="1" strokeLinecap="round" opacity="0.8">
        <path d="M1180 190h26M1193 177v26" />
        <path d="M310 610h20M320 600v20" />
        <path d="M720 120h18M729 111v18" />
        <path d="M1390 560h22M1401 549v22" />
      </g>
    </svg>
  );
}

export default function ThemeBackdrop() {
  const { theme, backdrop } = useSettings();
  if (theme !== "escuro") return null;

  return (
    <div className="theme-backdrop" aria-hidden="true">
      {backdrop === "galaxia" ? <Galaxy /> : <BlackHole />}
    </div>
  );
}
