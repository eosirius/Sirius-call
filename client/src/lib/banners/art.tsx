import type { ComponentType, CSSProperties, ReactNode } from "react";
import type { BannerId } from "./catalog";

// A arte dos banners: SVG puro de 320x100, sem imagens.
// - Presets e prêmios de dias (3, 7, 31): estáticos.
// - Prêmios de 1 a 7 anos: movimento leve só com opacity/transform (CSS em styles/index.css, classes bn-*).
//   A intensidade cresce a cada ano: mais elementos animados, vibração (bn-shake) maior e mais rápida.
// Cada desenho recebe `u`, um prefixo único para os ids de gradiente (o mesmo banner pode aparecer duas vezes na tela).

export const BANNER_W = 320;
export const BANNER_H = 100;

interface ArtProps {
  u: string;
}

// ---- Ferramentas ---------------------------------------------------------------------------------

/** Gerador de números repetível: o mesmo banner sempre sai igual. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function Stars({
  seed,
  count,
  twinkle = 0,
  fast = false,
  color = "#fff",
  y0 = 0,
  y1 = BANNER_H,
}: {
  seed: number;
  count: number;
  /** Quantas das primeiras estrelas piscam (só nos banners de anos). */
  twinkle?: number;
  fast?: boolean;
  color?: string;
  y0?: number;
  y1?: number;
}) {
  const rand = rng(seed);
  const stars = Array.from({ length: count }, (_, i) => {
    const x = rand() * BANNER_W;
    const y = y0 + rand() * (y1 - y0);
    const r = 0.35 + rand() * rand() * 1.1;
    const o = 0.35 + rand() * 0.6;
    const delay = rand() * 3;
    const dur = (fast ? 0.9 : 2.2) + rand() * (fast ? 0.9 : 2.2);
    return { x, y, r, o, delay, dur, animated: i < twinkle };
  });
  return (
    <g fill={color}>
      {stars.map((s, i) =>
        s.animated ? (
          <circle
            key={i}
            cx={s.x.toFixed(1)}
            cy={s.y.toFixed(1)}
            r={s.r.toFixed(2)}
            className="bn-anim bn-twinkle"
            style={{ animationDelay: `-${s.delay.toFixed(2)}s`, animationDuration: `${s.dur.toFixed(2)}s` }}
            opacity={s.o}
          />
        ) : (
          <circle key={i} cx={s.x.toFixed(1)} cy={s.y.toFixed(1)} r={s.r.toFixed(2)} opacity={s.o} />
        )
      )}
    </g>
  );
}

/** Uma estrela de 4 pontas (centro cx,cy; raio r). */
function sparkPath(cx: number, cy: number, r: number, pinch = 0.18): string {
  const k = r * pinch;
  return `M${cx} ${cy - r}L${cx + k} ${cy - k}L${cx + r} ${cy}L${cx + k} ${cy + k}L${cx} ${cy + r}L${cx - k} ${cy + k}L${cx - r} ${cy}L${cx - k} ${cy - k}Z`;
}

function Sky({ u, from, to, angle = 90 }: { u: string; from: string; to: string; angle?: number }) {
  const rad = (angle * Math.PI) / 180;
  const x = Math.cos(rad) / 2;
  const y = Math.sin(rad) / 2;
  return (
    <>
      <defs>
        <linearGradient id={`${u}-sky`} x1={0.5 - x} y1={0.5 - y} x2={0.5 + x} y2={0.5 + y}>
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      <rect width={BANNER_W} height={BANNER_H} fill={`url(#${u}-sky)`} />
    </>
  );
}

function Glow({ u, id, color, opacity = 1 }: { u: string; id: string; color: string; opacity?: number }) {
  return (
    <radialGradient id={`${u}-${id}`}>
      <stop offset="0" stopColor={color} stopOpacity={opacity} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );
}

const TIER_COLORS = ["", "#94a3b8", "#7dd3fc", "#5eead4", "#c4b5fd", "#f0abfc", "#fdba74", "#fde047"];

/** Moldura e "estrelinhas de aniversário": uma por ano, mais vivas a cada marco. É o toque pessoal dos banners de anos. */
function YearsBadge({ years }: { years: number }) {
  const color = TIER_COLORS[years];
  return (
    <g>
      <rect
        x="0.75"
        y="0.75"
        width={BANNER_W - 1.5}
        height={BANNER_H - 1.5}
        fill="none"
        stroke={color}
        strokeOpacity={0.25 + years * 0.07}
        strokeWidth={0.8 + years * 0.12}
      />
      {years >= 7 && (
        <rect x="4" y="4" width={BANNER_W - 8} height={BANNER_H - 8} fill="none" stroke={color} strokeOpacity="0.4" strokeWidth="0.6" />
      )}
      <g fill={color}>
        {Array.from({ length: years }, (_, i) => (
          <path key={i} d={sparkPath(BANNER_W - 12 - i * 10, BANNER_H - 11, 4.2, 0.22)} opacity={0.75 + (i === years - 1 ? 0.25 : 0)} />
        ))}
      </g>
    </g>
  );
}

/** Vibração leve: amplitude (unidades do desenho) e duração do ciclo. Cresce de 1 para 7 anos. */
function shake(level: number): CSSProperties {
  const amp = [0, 0.22, 0.35, 0.55, 0.8, 1.1, 1.5, 2.0][level];
  const dur = [0, 2.6, 2.0, 1.5, 1.1, 0.8, 0.6, 0.45][level];
  return { "--amp": amp, animationDuration: `${dur}s` } as CSSProperties;
}

function Shake({ level, children }: { level: number; children: ReactNode }) {
  return (
    <g className="bn-anim bn-shake" style={shake(level)}>
      {children}
    </g>
  );
}

function spin(seconds: number, reverse = false): CSSProperties {
  return { animationDuration: `${seconds}s`, animationDirection: reverse ? "reverse" : "normal" };
}

// ---- Presets (estáticos) -------------------------------------------------------------------------

function Andromeda({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#040716" to="#101a3d" angle={30} />
      <defs>
        <Glow u={u} id="core" color="#fde7b0" />
        <radialGradient id={`${u}-disk`}>
          <stop offset="0" stopColor="#ffe9b8" stopOpacity="0.95" />
          <stop offset="0.25" stopColor="#a5b4fc" stopOpacity="0.6" />
          <stop offset="1" stopColor="#4f46e5" stopOpacity="0" />
        </radialGradient>
      </defs>
      <Stars seed={11} count={70} />
      <g transform="rotate(-24 200 52)">
        <ellipse cx="200" cy="52" rx="120" ry="26" fill={`url(#${u}-disk)`} />
        <ellipse cx="200" cy="52" rx="92" ry="17" fill="none" stroke="#c7d2fe" strokeOpacity="0.25" strokeWidth="1.2" />
        <ellipse cx="200" cy="52" rx="62" ry="10" fill="none" stroke="#e0e7ff" strokeOpacity="0.3" strokeWidth="1" />
        <ellipse cx="200" cy="52" rx="24" ry="7" fill={`url(#${u}-core)`} />
      </g>
      <circle cx="262" cy="70" r="6" fill="#a5b4fc" opacity="0.25" />
    </>
  );
}

function Carina({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#1a0a2e" to="#3b1230" angle={20} />
      <defs>
        <linearGradient id={`${u}-p1`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#7c2d12" />
          <stop offset="0.6" stopColor="#ea580c" />
          <stop offset="1" stopColor="#fbbf24" stopOpacity="0.8" />
        </linearGradient>
        <linearGradient id={`${u}-p2`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#581c87" />
          <stop offset="1" stopColor="#e879f9" stopOpacity="0.85" />
        </linearGradient>
        <Glow u={u} id="haze" color="#f472b6" opacity={0.55} />
      </defs>
      <ellipse cx="170" cy="40" rx="170" ry="48" fill={`url(#${u}-haze)`} />
      <Stars seed={23} count={60} />
      <path d="M40 100 C46 70 44 44 58 26 C66 16 78 22 78 38 C78 58 84 80 92 100Z" fill={`url(#${u}-p1)`} opacity="0.95" />
      <path d="M120 100 C126 76 128 56 140 40 C150 28 160 36 158 52 C156 70 164 84 172 100Z" fill={`url(#${u}-p2)`} opacity="0.9" />
      <path d="M210 100 C214 86 216 72 226 62 C234 54 242 62 240 72 C238 84 246 92 252 100Z" fill={`url(#${u}-p1)`} opacity="0.85" />
      <circle cx="274" cy="26" r="2" fill="#fff" />
      <circle cx="274" cy="26" r="9" fill="#fff" opacity="0.12" />
    </>
  );
}

function OrionBanner({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#050818" to="#12122e" />
      <defs>
        <Glow u={u} id="m42" color="#f472b6" opacity={0.7} />
        <Glow u={u} id="m42b" color="#6366f1" opacity={0.6} />
        <Glow u={u} id="star" color="#bfe3ff" />
      </defs>
      <ellipse cx="86" cy="62" rx="84" ry="42" fill={`url(#${u}-m42b)`} />
      <ellipse cx="78" cy="68" rx="56" ry="30" fill={`url(#${u}-m42)`} />
      <Stars seed={5} count={64} />
      <g>
        {[
          [196, 34, 5],
          [222, 46, 6],
          [250, 58, 5],
        ].map(([x, y, r], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r={r * 3.2} fill={`url(#${u}-star)`} opacity="0.9" />
            <circle cx={x} cy={y} r={r * 0.55} fill="#fff" />
          </g>
        ))}
        <path d="M196 34 L250 58" stroke="#bfe3ff" strokeOpacity="0.18" strokeWidth="0.8" />
      </g>
      <circle cx="170" cy="12" r="3.2" fill="#fdba74" />
      <circle cx="290" cy="86" r="3" fill="#93c5fd" />
    </>
  );
}

function SiriusBanner({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#030c1c" to="#0b2f55" angle={0} />
      <defs>
        <Glow u={u} id="halo" color="#7dd3fc" opacity={0.85} />
      </defs>
      <Stars seed={31} count={80} />
      <circle cx="200" cy="50" r="64" fill={`url(#${u}-halo)`} />
      <path d={sparkPath(200, 50, 52, 0.07)} fill="#e0f7ff" opacity="0.95" />
      <path d={sparkPath(200, 50, 26, 0.16)} fill="#fff" transform="rotate(45 200 50)" opacity="0.8" />
      <circle cx="200" cy="50" r="5" fill="#fff" />
    </>
  );
}

function VegaBanner({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#06102a" to="#1b2a6b" angle={60} />
      <defs>
        <Glow u={u} id="halo" color="#c7d2fe" opacity={0.8} />
      </defs>
      <Stars seed={41} count={64} />
      <g stroke="#a5b4fc" strokeOpacity="0.45" strokeWidth="0.9" fill="none">
        <path d="M110 66 L132 82 L150 70 L128 54 Z" />
        <path d="M110 66 L82 40" />
      </g>
      {[
        [110, 66],
        [132, 82],
        [150, 70],
        [128, 54],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="2.3" fill="#dbeafe" />
      ))}
      <circle cx="238" cy="38" r="48" fill={`url(#${u}-halo)`} />
      <circle cx="238" cy="38" r="9" fill="#f0f9ff" />
      <path d={sparkPath(238, 38, 24, 0.1)} fill="#fff" opacity="0.8" />
    </>
  );
}

function PleiadesBanner({ u }: ArtProps) {
  const stars = [
    [118, 44, 5.5],
    [140, 36, 4.4],
    [160, 50, 6],
    [182, 40, 4.8],
    [196, 62, 4],
    [150, 70, 3.6],
    [128, 62, 3.2],
  ];
  return (
    <>
      <Sky u={u} from="#050a1f" to="#0c1f4a" angle={110} />
      <defs>
        <Glow u={u} id="veil" color="#60a5fa" opacity={0.5} />
        <Glow u={u} id="s" color="#9ec5ff" />
      </defs>
      <ellipse cx="156" cy="52" rx="110" ry="46" fill={`url(#${u}-veil)`} />
      <Stars seed={53} count={56} />
      {stars.map(([x, y, r], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r * 3} fill={`url(#${u}-s)`} />
          <circle cx={x} cy={y} r={r * 0.5} fill="#fff" />
        </g>
      ))}
    </>
  );
}

function ViaLactea({ u }: ArtProps) {
  const rand = rng(67);
  const dense = Array.from({ length: 110 }, () => {
    const x = rand() * BANNER_W;
    const center = 78 - x * 0.2;
    const y = center + (rand() - 0.5) * (rand() * 46);
    return { x, y, r: 0.3 + rand() * 0.7, o: 0.3 + rand() * 0.6 };
  });
  return (
    <>
      <Sky u={u} from="#05060f" to="#0d1124" />
      <defs>
        <linearGradient id={`${u}-band`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#6d4aa8" stopOpacity="0.1" />
          <stop offset="0.5" stopColor="#d6c4ff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#4a7fd1" stopOpacity="0.15" />
        </linearGradient>
        <filter id={`${u}-soft`} x="-10%" y="-60%" width="120%" height="220%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
      </defs>
      <g transform="rotate(-9 160 50)">
        <rect x="-20" y="30" width="360" height="40" fill={`url(#${u}-band)`} filter={`url(#${u}-soft)`} />
      </g>
      <Stars seed={71} count={44} />
      <g fill="#f5f0ff">
        {dense.map((s, i) => (
          <circle key={i} cx={s.x.toFixed(1)} cy={s.y.toFixed(1)} r={s.r.toFixed(2)} opacity={s.o.toFixed(2)} />
        ))}
      </g>
    </>
  );
}

function Halley({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#050816" to="#0e1a3a" angle={150} />
      <defs>
        <linearGradient id={`${u}-tail`} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#e0f2fe" stopOpacity="0.9" />
          <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${u}-tail2`} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#fde68a" stopOpacity="0.6" />
          <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
        </linearGradient>
        <Glow u={u} id="head" color="#e0f7ff" />
      </defs>
      <Stars seed={83} count={72} />
      <g transform="rotate(-14 250 40)">
        <path d="M250 40 C190 30 90 20 -20 24 C80 38 170 46 250 40Z" fill={`url(#${u}-tail)`} opacity="0.9" />
        <path d="M250 40 C190 50 110 64 20 78 C110 66 190 52 250 40Z" fill={`url(#${u}-tail2)`} opacity="0.85" />
        <circle cx="250" cy="40" r="22" fill={`url(#${u}-head)`} />
        <circle cx="250" cy="40" r="5.5" fill="#fff" />
      </g>
    </>
  );
}

// ---- Prêmios por dias (estáticos) ------------------------------------------------------------------

function Day3({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#0a1124" to="#34508f" />
      <defs>
        <Glow u={u} id="moon" color="#fef3c7" opacity={0.5} />
      </defs>
      <Stars seed={91} count={34} y1={60} />
      <circle cx="248" cy="30" r="26" fill={`url(#${u}-moon)`} />
      <path d="M248 18 a12 12 0 1 0 0 24 a9.5 9.5 0 1 1 0 -24Z" fill="#fef3c7" />
      <path d="M0 100 L0 86 Q60 74 120 88 T240 84 T320 90 L320 100Z" fill="#0a1124" opacity="0.85" />
    </>
  );
}

function Day7({ u }: ArtProps) {
  const pts = [
    [60, 62],
    [96, 40],
    [136, 54],
    [172, 30],
    [214, 48],
    [252, 28],
    [286, 56],
  ];
  return (
    <>
      <Sky u={u} from="#0c0f2b" to="#2a2a6e" angle={20} />
      <Stars seed={93} count={52} />
      <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#a5b4fc" strokeOpacity="0.55" strokeWidth="0.9" />
      {pts.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="6" fill="#a5b4fc" opacity="0.18" />
          <circle cx={x} cy={y} r="2.2" fill="#eef2ff" />
        </g>
      ))}
    </>
  );
}

function Day31({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#06161f" to="#0f3d4a" angle={70} />
      <defs>
        <Glow u={u} id="halo" color="#e0f2fe" opacity={0.55} />
        <radialGradient id={`${u}-disc`} cx="0.4" cy="0.4">
          <stop offset="0" stopColor="#fffdf2" />
          <stop offset="1" stopColor="#d4dcc6" />
        </radialGradient>
      </defs>
      <Stars seed={97} count={48} />
      <circle cx="226" cy="50" r="70" fill={`url(#${u}-halo)`} />
      <circle cx="226" cy="50" r="34" fill={`url(#${u}-disc)`} />
      <g fill="#a8b39a" opacity="0.5">
        <circle cx="214" cy="40" r="7" />
        <circle cx="238" cy="58" r="9" />
        <circle cx="222" cy="66" r="4" />
        <circle cx="244" cy="36" r="3.5" />
      </g>
    </>
  );
}

// ---- Prêmios de 1 a 7 anos (com movimento) -------------------------------------------------------

function Year1({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#050b22" to="#10245a" />
      <Stars seed={101} count={60} twinkle={10} />
      <Shake level={1}>
        <circle cx="220" cy="50" r="34" fill="none" stroke="#7dd3fc" strokeOpacity="0.35" strokeWidth="1" />
        <circle cx="220" cy="50" r="13" fill="#2563eb" />
        <circle cx="216" cy="46" r="13" fill="#0b1b4a" opacity="0.35" />
        <g className="bn-anim bn-orbit" style={{ ...spin(14), transformOrigin: "220px 50px" }}>
          <circle cx="254" cy="50" r="2.6" fill="#e0f7ff" />
        </g>
      </Shake>
      <YearsBadge years={1} />
    </>
  );
}

function Year2({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#050816" to="#171a52" angle={140} />
      <defs>
        <linearGradient id={`${u}-tail`} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#e0f7ff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#6366f1" stopOpacity="0" />
        </linearGradient>
        <Glow u={u} id="head" color="#e0f7ff" />
      </defs>
      <Stars seed={103} count={64} twinkle={14} />
      <g className="bn-anim bn-comet" style={{ animationDuration: "9s", animationDelay: "-4.5s" }}>
        <Shake level={2}>
          <g transform="rotate(-10 120 50)">
            <path d="M120 50 L-70 40 L-70 60 Z" fill={`url(#${u}-tail)`} />
            <circle cx="120" cy="50" r="15" fill={`url(#${u}-head)`} />
            <circle cx="120" cy="50" r="4" fill="#fff" />
          </g>
        </Shake>
      </g>
      <YearsBadge years={2} />
    </>
  );
}

function Year3({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#030b16" to="#0a2a3a" />
      <defs>
        <linearGradient id={`${u}-a1`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#34d399" stopOpacity="0" />
          <stop offset="0.5" stopColor="#5eead4" stopOpacity="0.7" />
          <stop offset="1" stopColor="#a78bfa" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${u}-a2`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#22d3ee" stopOpacity="0" />
          <stop offset="0.6" stopColor="#4ade80" stopOpacity="0.6" />
          <stop offset="1" stopColor="#c084fc" stopOpacity="0" />
        </linearGradient>
      </defs>
      <Stars seed={107} count={52} twinkle={14} y1={70} />
      <g className="bn-anim bn-wave" style={{ animationDuration: "6s" }}>
        <path d="M-10 70 C40 20 80 70 130 36 S220 66 270 24 S320 50 340 40 L340 80 L-10 80Z" fill={`url(#${u}-a1)`} />
      </g>
      <g className="bn-anim bn-wave" style={{ animationDuration: "8.5s", animationDelay: "-3s" }}>
        <path d="M-10 78 C50 40 90 80 150 52 S240 76 300 40 L340 56 L340 90 L-10 90Z" fill={`url(#${u}-a2)`} opacity="0.85" />
      </g>
      <Shake level={3}>
        <path d="M0 100 L0 84 L34 62 L58 80 L96 52 L130 82 L170 66 L212 88 L256 58 L290 80 L320 66 L320 100Z" fill="#04101a" />
      </Shake>
      <YearsBadge years={3} />
    </>
  );
}

function Year4({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#0b0620" to="#1c0f45" angle={30} />
      <defs>
        <Glow u={u} id="n1" color="#a855f7" opacity={0.75} />
        <Glow u={u} id="n2" color="#ec4899" opacity={0.65} />
        <Glow u={u} id="n3" color="#38bdf8" opacity={0.6} />
      </defs>
      <g className="bn-anim bn-breathe" style={{ animationDuration: "5s", transformOrigin: "90px 60px" }}>
        <ellipse cx="90" cy="60" rx="90" ry="48" fill={`url(#${u}-n1)`} />
      </g>
      <g className="bn-anim bn-breathe" style={{ animationDuration: "6.5s", animationDelay: "-2s", transformOrigin: "190px 40px" }}>
        <ellipse cx="190" cy="40" rx="86" ry="44" fill={`url(#${u}-n2)`} />
      </g>
      <g className="bn-anim bn-breathe" style={{ animationDuration: "7.5s", animationDelay: "-4s", transformOrigin: "270px 66px" }}>
        <ellipse cx="270" cy="66" rx="74" ry="40" fill={`url(#${u}-n3)`} />
      </g>
      <Stars seed={109} count={60} twinkle={16} />
      <Shake level={4}>
        <g className="bn-anim bn-orbit" style={{ ...spin(18), transformOrigin: "160px 50px" }}>
          <circle cx="160" cy="50" r="30" fill="none" stroke="#f5d0fe" strokeOpacity="0.7" strokeWidth="1.4" strokeDasharray="3 7" />
        </g>
        <g className="bn-anim bn-orbit" style={{ ...spin(11, true), transformOrigin: "160px 50px" }}>
          <circle cx="160" cy="50" r="19" fill="none" stroke="#e0f2fe" strokeOpacity="0.6" strokeWidth="1" strokeDasharray="1 6" />
        </g>
        <circle cx="160" cy="50" r="5" fill="#fff" />
      </Shake>
      <YearsBadge years={4} />
    </>
  );
}

function Year5({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#08051c" to="#220a3d" />
      <defs>
        <Glow u={u} id="core" color="#f0abfc" opacity={0.9} />
        <linearGradient id={`${u}-beam`} x1="0" y1="0.5" x2="1" y2="0.5">
          <stop offset="0" stopColor="#f5d0fe" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fdf4ff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#f5d0fe" stopOpacity="0" />
        </linearGradient>
      </defs>
      <Stars seed={113} count={60} twinkle={18} fast />
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          cx="170"
          cy="50"
          r="14"
          fill="none"
          stroke="#f0abfc"
          strokeWidth="1.2"
          className="bn-anim bn-ring"
          style={{ animationDuration: "3s", animationDelay: `-${i}s`, transformOrigin: "170px 50px" }}
        />
      ))}
      <Shake level={5}>
        <circle cx="170" cy="50" r="30" fill={`url(#${u}-core)`} />
        <g className="bn-anim bn-orbit" style={{ ...spin(2.4), transformOrigin: "170px 50px" }}>
          <rect x="30" y="48.4" width="280" height="3.2" fill={`url(#${u}-beam)`} transform="rotate(-24 170 50)" />
        </g>
        <circle cx="170" cy="50" r="5" fill="#fff" />
      </Shake>
      <YearsBadge years={5} />
    </>
  );
}

function Year6({ u }: ArtProps) {
  return (
    <>
      <Sky u={u} from="#030308" to="#160a12" />
      <defs>
        <linearGradient id={`${u}-disk`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7c2d12" stopOpacity="0" />
          <stop offset="0.3" stopColor="#f97316" />
          <stop offset="0.5" stopColor="#fef3c7" />
          <stop offset="0.7" stopColor="#f97316" />
          <stop offset="1" stopColor="#7c2d12" stopOpacity="0" />
        </linearGradient>
        <Glow u={u} id="lens" color="#fb923c" opacity={0.5} />
      </defs>
      <Stars seed={127} count={66} twinkle={16} fast />
      <circle cx="160" cy="50" r="62" fill={`url(#${u}-lens)`} />
      <Shake level={6}>
        <g className="bn-anim bn-breathe" style={{ animationDuration: "3.2s", transformOrigin: "160px 50px" }}>
          <ellipse cx="160" cy="50" rx="108" ry="15" fill={`url(#${u}-disk)`} opacity="0.95" />
          <ellipse cx="160" cy="50" rx="78" ry="9" fill="none" stroke="#fde68a" strokeOpacity="0.7" strokeWidth="1" />
        </g>
        <g className="bn-anim bn-orbit" style={{ ...spin(5), transformOrigin: "160px 50px" }}>
          <circle cx="160" cy="50" r="30" fill="none" stroke="#fdba74" strokeOpacity="0.8" strokeWidth="1.6" strokeDasharray="14 22" />
        </g>
        <circle cx="160" cy="50" r="22" fill="#000" />
        <circle cx="160" cy="50" r="22" fill="none" stroke="#fed7aa" strokeWidth="1.6" strokeOpacity="0.9" />
        <ellipse cx="160" cy="28" rx="56" ry="5" fill="none" stroke="#fdba74" strokeOpacity="0.6" strokeWidth="1.2" />
        <ellipse cx="160" cy="72" rx="56" ry="5" fill="none" stroke="#fdba74" strokeOpacity="0.5" strokeWidth="1.2" />
      </Shake>
      <YearsBadge years={6} />
    </>
  );
}

function Year7({ u }: ArtProps) {
  const rand = rng(131);
  const sparks = Array.from({ length: 16 }, () => ({
    x: 20 + rand() * 280,
    y: 8 + rand() * 84,
    r: 1.4 + rand() * 2.4,
    d: rand() * 2,
    t: 0.6 + rand() * 0.9,
  }));
  return (
    <>
      <Sky u={u} from="#1a0505" to="#3b0d1a" angle={130} />
      <defs>
        <Glow u={u} id="blast" color="#fbbf24" opacity={0.95} />
        <Glow u={u} id="blast2" color="#ef4444" opacity={0.6} />
        <linearGradient id={`${u}-ray`} x1="0" y1="0.5" x2="1" y2="0.5">
          <stop offset="0" stopColor="#fde047" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fffbe0" stopOpacity="0.95" />
          <stop offset="1" stopColor="#fde047" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${u}-sheen`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff7c2" stopOpacity="0.5" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="160" cy="50" rx="170" ry="70" fill={`url(#${u}-blast2)`} />
      <Stars seed={137} count={44} twinkle={14} fast color="#ffe9b0" />
      {[0, 1].map((i) => (
        <circle
          key={i}
          cx="160"
          cy="50"
          r="22"
          fill="none"
          stroke="#fde68a"
          strokeWidth="1.6"
          className="bn-anim bn-ring"
          style={{ animationDuration: "2.2s", animationDelay: `-${i * 1.1}s`, transformOrigin: "160px 50px" }}
        />
      ))}
      <Shake level={7}>
        <g className="bn-anim bn-orbit" style={{ ...spin(9), transformOrigin: "160px 50px" }}>
          {Array.from({ length: 6 }, (_, i) => (
            <rect key={i} x="30" y="48.6" width="260" height="2.8" fill={`url(#${u}-ray)`} transform={`rotate(${i * 30} 160 50)`} />
          ))}
        </g>
        <circle cx="160" cy="50" r="46" fill={`url(#${u}-blast)`} className="bn-anim bn-breathe" style={{ animationDuration: "1.6s", transformOrigin: "160px 50px" }} />
        <circle cx="160" cy="50" r="9" fill="#fffbe6" />
      </Shake>
      <g fill="#fde68a">
        {sparks.map((s, i) => (
          <path
            key={i}
            d={sparkPath(s.x, s.y, s.r * 1.6, 0.2)}
            className="bn-anim bn-twinkle"
            style={{ animationDelay: `-${s.d.toFixed(2)}s`, animationDuration: `${s.t.toFixed(2)}s`, transformOrigin: `${s.x.toFixed(1)}px ${s.y.toFixed(1)}px` }}
          />
        ))}
      </g>
      <g transform="skewX(-18)">
        <rect x="-120" y="0" width="120" height="100" fill={`url(#${u}-sheen)`} className="bn-anim bn-sheen" style={{ animationDuration: "4.5s" }} />
      </g>
      <YearsBadge years={7} />
    </>
  );
}

// ---- Tabela --------------------------------------------------------------------------------------

export const BANNER_ART: Record<BannerId, ComponentType<ArtProps>> = {
  andromeda: Andromeda,
  carina: Carina,
  orion: OrionBanner,
  sirius: SiriusBanner,
  vega: VegaBanner,
  pleiades: PleiadesBanner,
  "via-lactea": ViaLactea,
  halley: Halley,
  d3: Day3,
  d7: Day7,
  d31: Day31,
  y1: Year1,
  y2: Year2,
  y3: Year3,
  y4: Year4,
  y5: Year5,
  y6: Year6,
  y7: Year7,
};
