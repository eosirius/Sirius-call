import type { ComponentType } from "react";

// A galeria do universo: as fotos prontas que uma constelação pode usar. São ilustrações em SVG (64x64) desenhadas aqui mesmo,
// sem arquivo de imagem e sem filtros (só gradientes), então não pesam nem durante as chamadas. Não são fotografias reais.
// Os ids precisam bater com server/src/groups/icons.ts.

export const UNIVERSE_IDS = [
  "via-lactea",
  "andromeda",
  "redemoinho",
  "galaxia-anel",
  "buraco-negro",
  "quasar",
  "nebulosa-orion",
  "nebulosa-rosa",
  "nebulosa-verde",
  "supernova",
  "pulsar",
  "sirius",
  "gigante-azul",
  "gigante-vermelha",
  "sol",
  "terra",
  "lua",
  "marte",
  "jupiter",
  "saturno",
  "netuno",
  "cometa",
  "aglomerado",
  "eclipse",
] as const;
export type UniverseId = (typeof UNIVERSE_IDS)[number];

export function isUniverseId(value: string): value is UniverseId {
  return (UNIVERSE_IDS as readonly string[]).includes(value);
}

export type UniverseCategory = "Galáxias" | "Nebulosas" | "Estrelas" | "Planetas e luas" | "Fenômenos";

interface ArtProps {
  /** Sufixo único deste desenho na tela: dois desenhos iguais na mesma tela não podem repartir ids de gradiente. */
  u: string;
}

export interface UniverseInfo {
  id: UniverseId;
  name: string;
  category: UniverseCategory;
  Art: ComponentType<ArtProps>;
}

// ---------------------------------------------------------------------------------------------
// Peças compartilhadas

/** Estrelinhas do fundo, sempre nos mesmos lugares para o mesmo desenho (gerador simples, sem Math.random). */
function Dust({ seed, count = 16, color = "#ffffff" }: { seed: number; count?: number; color?: string }) {
  let x = seed * 9301 + 49297;
  const next = () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
  const stars = Array.from({ length: count }, () => ({ cx: 2 + next() * 60, cy: 2 + next() * 60, r: 0.3 + next() * 0.7, o: 0.35 + next() * 0.65 }));
  return (
    <>
      {stars.map((s, i) => (
        <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={color} opacity={s.o} />
      ))}
    </>
  );
}

/** Céu de fundo: escuro, com um leve brilho no centro. */
function Space({ u, inner = "#16224a", outer = "#050813" }: { u: string; inner?: string; outer?: string }) {
  return (
    <>
      <defs>
        <radialGradient id={`${u}bg`} cx="50%" cy="50%" r="75%">
          <stop offset="0" stopColor={inner} />
          <stop offset="1" stopColor={outer} />
        </radialGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#${u}bg)`} />
    </>
  );
}

/** Um brilho redondo que some devagar (no lugar de um filtro de desfoque). */
function Glow({ u, name, color, opacity = 1 }: { u: string; name: string; color: string; opacity?: number }) {
  return (
    <radialGradient id={`${u}${name}`} cx="50%" cy="50%" r="50%">
      <stop offset="0" stopColor={color} stopOpacity={opacity} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );
}

/** Uma esfera iluminada de cima à esquerda (planetas, luas, estrelas). */
function Sphere({ u, name, light, mid, dark }: { u: string; name: string; light: string; mid: string; dark: string }) {
  return (
    <radialGradient id={`${u}${name}`} cx="35%" cy="32%" r="75%">
      <stop offset="0" stopColor={light} />
      <stop offset="0.5" stopColor={mid} />
      <stop offset="1" stopColor={dark} />
    </radialGradient>
  );
}

// ---------------------------------------------------------------------------------------------
// Galáxias

function ViaLactea({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#1a1f45" />
      <defs>
        <Glow u={u} name="band" color="#c8b8ff" opacity={0.85} />
        <Glow u={u} name="core" color="#fff1c2" />
      </defs>
      <Dust seed={1} count={26} />
      <g transform="rotate(-28 32 32)">
        <ellipse cx="32" cy="32" rx="34" ry="8.5" fill={`url(#${u}band)`} />
        <ellipse cx="32" cy="32" rx="26" ry="3.2" fill="#0a0d22" opacity="0.55" />
        <ellipse cx="32" cy="32" rx="11" ry="7" fill={`url(#${u}core)`} />
        <Dust seed={7} count={22} color="#ffe9c7" />
      </g>
    </>
  );
}

function Andromeda({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#111a3c" />
      <defs>
        <Glow u={u} name="halo" color="#8fa8ff" opacity={0.75} />
        <Glow u={u} name="core" color="#fff4d6" />
        <Glow u={u} name="mini" color="#b9c7ff" opacity={0.9} />
      </defs>
      <Dust seed={2} count={20} />
      <g transform="rotate(-35 32 32)">
        <ellipse cx="32" cy="32" rx="30" ry="12" fill={`url(#${u}halo)`} />
        <ellipse cx="32" cy="32" rx="21" ry="7" fill="none" stroke="#7a8dff" strokeOpacity="0.45" strokeWidth="1.2" />
        <ellipse cx="32" cy="32" rx="14" ry="4.6" fill="none" stroke="#c0cbff" strokeOpacity="0.5" strokeWidth="0.9" />
        <ellipse cx="32" cy="32" rx="8" ry="5" fill={`url(#${u}core)`} />
      </g>
      <ellipse cx="50" cy="16" rx="5" ry="3.6" fill={`url(#${u}mini)`} />
    </>
  );
}

function Redemoinho({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#14204a" />
      <defs>
        <Glow u={u} name="core" color="#fff2cc" />
        <Glow u={u} name="halo" color="#6f8cff" opacity={0.5} />
      </defs>
      <Dust seed={3} count={18} />
      <circle cx="32" cy="32" r="28" fill={`url(#${u}halo)`} />
      <g fill="none" strokeLinecap="round">
        <path d="M32 32 C 34 22, 48 20, 54 30 C 58 40, 46 54, 32 54" stroke="#8aa4ff" strokeWidth="5" strokeOpacity="0.55" />
        <path d="M32 32 C 30 42, 16 44, 10 34 C 6 24, 18 10, 32 10" stroke="#8aa4ff" strokeWidth="5" strokeOpacity="0.55" />
        <path d="M32 32 C 34 25, 44 24, 48 31 C 51 38, 42 47, 32 47" stroke="#d8e1ff" strokeWidth="1.6" strokeOpacity="0.8" />
        <path d="M32 32 C 30 39, 20 40, 16 33 C 13 26, 22 17, 32 17" stroke="#d8e1ff" strokeWidth="1.6" strokeOpacity="0.8" />
      </g>
      <circle cx="32" cy="32" r="9" fill={`url(#${u}core)`} />
      <circle cx="49" cy="46" r="2.6" fill="#a9baff" opacity="0.8" />
    </>
  );
}

function GalaxiaAnel({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#1b1440" />
      <defs>
        <Glow u={u} name="core" color="#ffd98a" />
        <Glow u={u} name="halo" color="#5ad1ff" opacity={0.4} />
      </defs>
      <Dust seed={4} count={20} />
      <ellipse cx="32" cy="32" rx="28" ry="22" fill={`url(#${u}halo)`} />
      <ellipse cx="32" cy="32" rx="21" ry="15" fill="none" stroke="#4fd0ff" strokeWidth="4" strokeOpacity="0.75" />
      <ellipse cx="32" cy="32" rx="21" ry="15" fill="none" stroke="#e8fbff" strokeWidth="1" strokeOpacity="0.8" />
      <ellipse cx="32" cy="32" rx="9" ry="6.5" fill={`url(#${u}core)`} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Fenômenos

function BuracoNegro({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#1a1030" outer="#030308" />
      <defs>
        <linearGradient id={`${u}disk`} x1="0" x2="1">
          <stop offset="0" stopColor="#ff6a1f" stopOpacity="0" />
          <stop offset="0.25" stopColor="#ff8a2a" />
          <stop offset="0.5" stopColor="#ffe7a6" />
          <stop offset="0.75" stopColor="#ff8a2a" />
          <stop offset="1" stopColor="#ff6a1f" stopOpacity="0" />
        </linearGradient>
        <Glow u={u} name="halo" color="#ff9a3c" opacity={0.55} />
      </defs>
      <Dust seed={5} count={22} />
      <circle cx="32" cy="32" r="26" fill={`url(#${u}halo)`} />
      {/* parte de trás do disco (curvada sobre o topo) */}
      <path d="M6 32 C 14 8, 50 8, 58 32 C 50 20, 14 20, 6 32 Z" fill={`url(#${u}disk)`} opacity="0.9" />
      <circle cx="32" cy="32" r="11" fill="#000" />
      <circle cx="32" cy="32" r="11.6" fill="none" stroke="#ffd9a0" strokeWidth="0.8" strokeOpacity="0.85" />
      {/* parte da frente do disco, cruzando diante do buraco */}
      <path d="M3 33 C 16 46, 48 46, 61 33 C 48 38, 16 38, 3 33 Z" fill={`url(#${u}disk)`} />
    </>
  );
}

function Quasar({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#101a44" />
      <defs>
        <Glow u={u} name="core" color="#ffffff" />
        <Glow u={u} name="halo" color="#7fb2ff" opacity={0.8} />
        <linearGradient id={`${u}jet`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#9fd0ff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#d9ecff" />
          <stop offset="1" stopColor="#9fd0ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <Dust seed={6} count={20} />
      <rect x="29.6" y="1" width="4.8" height="62" rx="2.4" fill={`url(#${u}jet)`} />
      <circle cx="32" cy="32" r="22" fill={`url(#${u}halo)`} />
      <ellipse cx="32" cy="32" rx="15" ry="4" fill="none" stroke="#bfe0ff" strokeOpacity="0.7" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="8" fill={`url(#${u}core)`} />
    </>
  );
}

function Supernova({ u }: ArtProps) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <>
      <Space u={u} inner="#2a1233" />
      <defs>
        <Glow u={u} name="core" color="#ffffff" />
        <Glow u={u} name="blast" color="#ff7a3a" opacity={0.8} />
      </defs>
      <Dust seed={8} count={16} />
      <circle cx="32" cy="32" r="29" fill={`url(#${u}blast)`} />
      <circle cx="32" cy="32" r="24" fill="none" stroke="#ff9d57" strokeWidth="2.4" strokeOpacity="0.7" strokeDasharray="3 2.4" />
      <circle cx="32" cy="32" r="17" fill="none" stroke="#ffd27a" strokeWidth="1.4" strokeOpacity="0.8" />
      {rays.map((deg) => (
        <line key={deg} x1="32" y1="32" x2="32" y2={deg % 90 === 0 ? 3 : 11} stroke="#ffe9b8" strokeWidth={deg % 90 === 0 ? 1.8 : 1} strokeLinecap="round" strokeOpacity="0.9" transform={`rotate(${deg} 32 32)`} />
      ))}
      <circle cx="32" cy="32" r="9" fill={`url(#${u}core)`} />
    </>
  );
}

function Pulsar({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#0f1c4a" />
      <defs>
        <Glow u={u} name="core" color="#ffffff" />
        <Glow u={u} name="halo" color="#59a8ff" opacity={0.6} />
        <linearGradient id={`${u}beam`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#6fd6ff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#c9f1ff" />
          <stop offset="1" stopColor="#6fd6ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <Dust seed={9} count={18} />
      <circle cx="32" cy="32" r="20" fill={`url(#${u}halo)`} />
      <g transform="rotate(32 32 32)">
        <path d="M32 2 L35.4 32 L28.6 32 Z" fill={`url(#${u}beam)`} />
        <path d="M32 62 L28.6 32 L35.4 32 Z" fill={`url(#${u}beam)`} />
      </g>
      <circle cx="32" cy="32" r="13" fill="none" stroke="#8ad8ff" strokeWidth="0.8" strokeOpacity="0.6" />
      <circle cx="32" cy="32" r="5" fill={`url(#${u}core)`} />
    </>
  );
}

function Cometa({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#12204a" />
      <defs>
        <linearGradient id={`${u}tail`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#7be3ff" stopOpacity="0" />
          <stop offset="1" stopColor="#e6fbff" />
        </linearGradient>
        <Glow u={u} name="head" color="#e6fbff" />
      </defs>
      <Dust seed={10} count={22} />
      <path d="M4 6 L47 40 L40 47 Z" fill={`url(#${u}tail)`} opacity="0.85" />
      <path d="M12 2 L48 38 L44 42 Z" fill={`url(#${u}tail)`} opacity="0.5" />
      <circle cx="46" cy="44" r="12" fill={`url(#${u}head)`} />
      <circle cx="46" cy="44" r="4.6" fill="#ffffff" />
    </>
  );
}

function Eclipse({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#0d1536" outer="#02030a" />
      <defs>
        <Glow u={u} name="corona" color="#ffe9b0" opacity={0.95} />
      </defs>
      <Dust seed={11} count={16} />
      <circle cx="32" cy="32" r="28" fill={`url(#${u}corona)`} />
      <circle cx="32" cy="32" r="15" fill="none" stroke="#fff6dc" strokeWidth="1.6" />
      <circle cx="32" cy="32" r="14" fill="#04050c" />
      <circle cx="42" cy="22" r="2.2" fill="#fff6dc" />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Nebulosas

function NebulosaOrion({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#1b1038" />
      <defs>
        <Glow u={u} name="a" color="#ff5fa8" opacity={0.85} />
        <Glow u={u} name="b" color="#6a5bff" opacity={0.85} />
        <Glow u={u} name="c" color="#3fd0ff" opacity={0.65} />
        <Glow u={u} name="d" color="#ffd3a0" />
      </defs>
      <Dust seed={12} count={20} />
      <ellipse cx="26" cy="30" rx="24" ry="19" fill={`url(#${u}b)`} />
      <ellipse cx="38" cy="26" rx="22" ry="16" fill={`url(#${u}a)`} />
      <ellipse cx="36" cy="42" rx="20" ry="13" fill={`url(#${u}c)`} />
      <circle cx="32" cy="32" r="7" fill={`url(#${u}d)`} />
      <g fill="#ffffff">
        <circle cx="30" cy="31" r="1.3" />
        <circle cx="34.5" cy="33" r="1" />
        <circle cx="32" cy="35.5" r="0.9" />
        <circle cx="31.5" cy="29" r="0.7" />
      </g>
    </>
  );
}

function NebulosaRosa({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#2a1034" />
      <defs>
        <Glow u={u} name="a" color="#ff6fb5" opacity={0.9} />
        <Glow u={u} name="b" color="#c04bff" opacity={0.75} />
        <Glow u={u} name="c" color="#ffb3d9" opacity={0.7} />
      </defs>
      <Dust seed={13} count={22} color="#ffe4f2" />
      <ellipse cx="22" cy="24" rx="22" ry="16" fill={`url(#${u}b)`} />
      <ellipse cx="42" cy="38" rx="24" ry="18" fill={`url(#${u}a)`} />
      <ellipse cx="34" cy="30" rx="14" ry="10" fill={`url(#${u}c)`} />
      <path d="M8 50 C 20 40, 28 54, 42 46" fill="none" stroke="#ffc6e2" strokeWidth="1" strokeOpacity="0.5" />
    </>
  );
}

function NebulosaVerde({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#06232c" />
      <defs>
        <Glow u={u} name="halo" color="#3dffc0" opacity={0.5} />
        <Glow u={u} name="core" color="#e8fff7" />
      </defs>
      <Dust seed={14} count={18} />
      <circle cx="32" cy="32" r="28" fill={`url(#${u}halo)`} />
      <circle cx="32" cy="32" r="19" fill="none" stroke="#35f0b4" strokeWidth="6" strokeOpacity="0.55" />
      <circle cx="32" cy="32" r="19" fill="none" stroke="#a6ffe4" strokeWidth="1.2" strokeOpacity="0.8" />
      <circle cx="32" cy="32" r="12.5" fill="none" stroke="#ff6f8f" strokeWidth="2.4" strokeOpacity="0.55" />
      <circle cx="32" cy="32" r="4" fill={`url(#${u}core)`} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Estrelas

function Sirius({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#12214f" />
      <defs>
        <Glow u={u} name="halo" color="#bfe0ff" opacity={0.85} />
        <Glow u={u} name="core" color="#ffffff" />
      </defs>
      <Dust seed={15} count={22} />
      <circle cx="32" cy="32" r="26" fill={`url(#${u}halo)`} />
      <path d="M32 2 L35 29 L62 32 L35 35 L32 62 L29 35 L2 32 L29 29 Z" fill="#eaf5ff" />
      <path d="M32 14 L33.6 30.4 L50 32 L33.6 33.6 L32 50 L30.4 33.6 L14 32 L30.4 30.4 Z" fill="#ffffff" />
      <circle cx="32" cy="32" r="6" fill={`url(#${u}core)`} />
      <circle cx="51" cy="50" r="2" fill="#dfe9ff" />
    </>
  );
}

function GiganteAzul({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#0f2058" />
      <defs>
        <Glow u={u} name="halo" color="#5aa8ff" opacity={0.9} />
        <Sphere u={u} name="s" light="#ffffff" mid="#78b8ff" dark="#2d5fe0" />
      </defs>
      <Dust seed={16} count={18} />
      <circle cx="32" cy="32" r="30" fill={`url(#${u}halo)`} />
      <circle cx="32" cy="32" r="15" fill={`url(#${u}s)`} />
    </>
  );
}

function GiganteVermelha({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#2a0f1a" />
      <defs>
        <Glow u={u} name="halo" color="#ff5a2a" opacity={0.6} />
        <Sphere u={u} name="s" light="#ffd29a" mid="#ff6a2f" dark="#8a1608" />
      </defs>
      <Dust seed={17} count={16} color="#ffd9c4" />
      <circle cx="32" cy="32" r="30" fill={`url(#${u}halo)`} />
      <circle cx="32" cy="32" r="21" fill={`url(#${u}s)`} />
      <g fill="#7a1206" opacity="0.35">
        <circle cx="26" cy="28" r="3.4" />
        <circle cx="38" cy="36" r="4.2" />
        <circle cx="31" cy="41" r="2.6" />
        <circle cx="40" cy="25" r="2.2" />
      </g>
    </>
  );
}

function Sol({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#1f1a3c" />
      <defs>
        <Glow u={u} name="corona" color="#ffcc55" opacity={0.85} />
        <Sphere u={u} name="s" light="#fffbd0" mid="#ffc83a" dark="#ff7a14" />
      </defs>
      <Dust seed={18} count={14} />
      <circle cx="32" cy="32" r="31" fill={`url(#${u}corona)`} />
      <circle cx="32" cy="32" r="16" fill={`url(#${u}s)`} />
      <path d="M44 22 C 50 26, 50 34, 45 40" fill="none" stroke="#ff9a2e" strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.85" />
    </>
  );
}

function Aglomerado({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#14204a" />
      <defs>
        <Glow u={u} name="halo" color="#a9bdff" opacity={0.55} />
      </defs>
      <circle cx="32" cy="32" r="28" fill={`url(#${u}halo)`} />
      <Dust seed={19} count={46} color="#fff3d6" />
      <Dust seed={20} count={26} color="#bcd0ff" />
      <Dust seed={21} count={12} color="#ffc9a0" />
      <circle cx="32" cy="32" r="4.4" fill="#ffffff" opacity="0.9" />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Planetas e luas

function Terra({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#0f1e46" />
      <defs>
        <Glow u={u} name="atm" color="#6fc3ff" opacity={0.75} />
        <Sphere u={u} name="s" light="#8fd2ff" mid="#2a74d8" dark="#0b2a73" />
        <clipPath id={`${u}clip`}>
          <circle cx="32" cy="32" r="20" />
        </clipPath>
      </defs>
      <Dust seed={22} count={16} />
      <circle cx="32" cy="32" r="26" fill={`url(#${u}atm)`} />
      <circle cx="32" cy="32" r="20" fill={`url(#${u}s)`} />
      <g clipPath={`url(#${u}clip)`}>
        <path d="M18 22 C 24 16, 32 20, 30 27 C 28 33, 20 32, 17 36 C 14 30, 14 26, 18 22 Z" fill="#4cae5a" />
        <path d="M36 30 C 44 28, 50 34, 46 42 C 42 48, 36 44, 38 38 C 34 36, 33 32, 36 30 Z" fill="#43a052" />
        <path d="M22 11 C 30 9, 40 11, 44 15" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.85" />
        <path d="M14 40 C 22 44, 30 42, 36 48" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.7" />
        <circle cx="46" cy="46" r="26" fill="#030818" opacity="0.28" />
      </g>
    </>
  );
}

function Lua({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#101a3a" />
      <defs>
        <Sphere u={u} name="s" light="#ffffff" mid="#c5c9d4" dark="#5c6070" />
      </defs>
      <Dust seed={23} count={20} />
      <circle cx="32" cy="32" r="21" fill={`url(#${u}s)`} />
      <g fill="#7d8294" opacity="0.55">
        <circle cx="25" cy="26" r="4.2" />
        <circle cx="38" cy="22" r="2.6" />
        <circle cx="39" cy="38" r="5.2" />
        <circle cx="27" cy="40" r="2.4" />
        <circle cx="33" cy="31" r="1.8" />
      </g>
    </>
  );
}

function Marte({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#221424" />
      <defs>
        <Glow u={u} name="atm" color="#ff8a5a" opacity={0.4} />
        <Sphere u={u} name="s" light="#ffc79a" mid="#d2552a" dark="#6a1c0c" />
        <clipPath id={`${u}clip`}>
          <circle cx="32" cy="32" r="20" />
        </clipPath>
      </defs>
      <Dust seed={24} count={16} />
      <circle cx="32" cy="32" r="26" fill={`url(#${u}atm)`} />
      <circle cx="32" cy="32" r="20" fill={`url(#${u}s)`} />
      <g clipPath={`url(#${u}clip)`}>
        <ellipse cx="32" cy="12.5" rx="9" ry="3.4" fill="#fff4ee" opacity="0.9" />
        <path d="M14 34 C 22 30, 28 38, 36 34 C 42 31, 46 36, 50 33" fill="none" stroke="#7a2410" strokeWidth="3" strokeOpacity="0.5" strokeLinecap="round" />
        <circle cx="44" cy="44" r="26" fill="#12060a" opacity="0.28" />
      </g>
    </>
  );
}

function Jupiter({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#1a1530" />
      <defs>
        <Sphere u={u} name="s" light="#fff1d6" mid="#e2b685" dark="#8a5a36" />
        <clipPath id={`${u}clip`}>
          <circle cx="32" cy="32" r="22" />
        </clipPath>
      </defs>
      <Dust seed={25} count={16} />
      <circle cx="32" cy="32" r="22" fill={`url(#${u}s)`} />
      <g clipPath={`url(#${u}clip)`}>
        <rect x="8" y="18" width="48" height="4.4" fill="#b5703c" opacity="0.7" />
        <rect x="8" y="26" width="48" height="3" fill="#f6dcb4" opacity="0.7" />
        <rect x="8" y="32" width="48" height="5" fill="#a65f33" opacity="0.65" />
        <rect x="8" y="41" width="48" height="3.4" fill="#e9c595" opacity="0.7" />
        <ellipse cx="40" cy="38" rx="5.2" ry="3" fill="#c4452b" opacity="0.9" />
        <circle cx="46" cy="46" r="28" fill="#0a0612" opacity="0.28" />
      </g>
    </>
  );
}

function Saturno({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#17163a" />
      <defs>
        <Sphere u={u} name="s" light="#fff4d0" mid="#e8c47e" dark="#8a6a34" />
        <clipPath id={`${u}clip`}>
          <circle cx="32" cy="32" r="14" />
        </clipPath>
      </defs>
      <Dust seed={26} count={16} />
      {/* anel, parte de trás */}
      <g transform="rotate(-20 32 32)">
        <ellipse cx="32" cy="32" rx="29" ry="8.6" fill="none" stroke="#d9b877" strokeWidth="3" strokeOpacity="0.85" />
        <ellipse cx="32" cy="32" rx="23" ry="6.4" fill="none" stroke="#f1dcaa" strokeWidth="1.4" strokeOpacity="0.8" />
      </g>
      <circle cx="32" cy="32" r="14" fill={`url(#${u}s)`} />
      <g clipPath={`url(#${u}clip)`}>
        <rect x="14" y="27" width="36" height="2.4" fill="#b98a46" opacity="0.5" />
        <rect x="14" y="35" width="36" height="2.2" fill="#b98a46" opacity="0.45" />
      </g>
      {/* anel, parte da frente */}
      <g transform="rotate(-20 32 32)">
        <path d="M3 32 A29 8.6 0 0 0 61 32" fill="none" stroke="#e7c985" strokeWidth="3" strokeOpacity="0.95" />
        <path d="M9 32 A23 6.4 0 0 0 55 32" fill="none" stroke="#fff0c6" strokeWidth="1.4" strokeOpacity="0.9" />
      </g>
    </>
  );
}

function Netuno({ u }: ArtProps) {
  return (
    <>
      <Space u={u} inner="#0c1a4a" />
      <defs>
        <Glow u={u} name="atm" color="#4f7bff" opacity={0.55} />
        <Sphere u={u} name="s" light="#9fc2ff" mid="#2f55e0" dark="#0f1f78" />
        <clipPath id={`${u}clip`}>
          <circle cx="32" cy="32" r="20" />
        </clipPath>
      </defs>
      <Dust seed={27} count={18} />
      <circle cx="32" cy="32" r="27" fill={`url(#${u}atm)`} />
      <circle cx="32" cy="32" r="20" fill={`url(#${u}s)`} />
      <g clipPath={`url(#${u}clip)`}>
        <path d="M10 28 C 22 24, 40 32, 54 27" fill="none" stroke="#c9dcff" strokeWidth="1.8" strokeOpacity="0.55" strokeLinecap="round" />
        <ellipse cx="38" cy="38" rx="4.4" ry="2.4" fill="#0b1660" opacity="0.7" />
        <circle cx="46" cy="46" r="26" fill="#040a2a" opacity="0.3" />
      </g>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// O catálogo, na ordem em que aparece na galeria

export const UNIVERSE: readonly UniverseInfo[] = [
  { id: "via-lactea", name: "Via Láctea", category: "Galáxias", Art: ViaLactea },
  { id: "andromeda", name: "Andrômeda", category: "Galáxias", Art: Andromeda },
  { id: "redemoinho", name: "Galáxia do Redemoinho", category: "Galáxias", Art: Redemoinho },
  { id: "galaxia-anel", name: "Galáxia em anel", category: "Galáxias", Art: GalaxiaAnel },
  { id: "buraco-negro", name: "Buraco negro", category: "Fenômenos", Art: BuracoNegro },
  { id: "quasar", name: "Quasar", category: "Fenômenos", Art: Quasar },
  { id: "supernova", name: "Supernova", category: "Fenômenos", Art: Supernova },
  { id: "pulsar", name: "Pulsar", category: "Fenômenos", Art: Pulsar },
  { id: "cometa", name: "Cometa", category: "Fenômenos", Art: Cometa },
  { id: "eclipse", name: "Eclipse", category: "Fenômenos", Art: Eclipse },
  { id: "nebulosa-orion", name: "Nebulosa de Órion", category: "Nebulosas", Art: NebulosaOrion },
  { id: "nebulosa-rosa", name: "Nebulosa rosa", category: "Nebulosas", Art: NebulosaRosa },
  { id: "nebulosa-verde", name: "Nebulosa planetária", category: "Nebulosas", Art: NebulosaVerde },
  { id: "sirius", name: "Sirius", category: "Estrelas", Art: Sirius },
  { id: "gigante-azul", name: "Gigante azul", category: "Estrelas", Art: GiganteAzul },
  { id: "gigante-vermelha", name: "Gigante vermelha", category: "Estrelas", Art: GiganteVermelha },
  { id: "sol", name: "Sol", category: "Estrelas", Art: Sol },
  { id: "aglomerado", name: "Aglomerado estelar", category: "Estrelas", Art: Aglomerado },
  { id: "terra", name: "Terra", category: "Planetas e luas", Art: Terra },
  { id: "lua", name: "Lua", category: "Planetas e luas", Art: Lua },
  { id: "marte", name: "Marte", category: "Planetas e luas", Art: Marte },
  { id: "jupiter", name: "Júpiter", category: "Planetas e luas", Art: Jupiter },
  { id: "saturno", name: "Saturno", category: "Planetas e luas", Art: Saturno },
  { id: "netuno", name: "Netuno", category: "Planetas e luas", Art: Netuno },
];

export const UNIVERSE_CATEGORIES: readonly UniverseCategory[] = ["Galáxias", "Fenômenos", "Nebulosas", "Estrelas", "Planetas e luas"];

export function universeInfo(id: UniverseId): UniverseInfo {
  return UNIVERSE.find((item) => item.id === id) ?? UNIVERSE[0];
}
