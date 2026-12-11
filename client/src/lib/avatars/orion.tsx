import type { ComponentType } from "react";

// Os bonecos do Sirius-call: sete estrelas de Órion e a "Estrela escura", todos em estilo anime.
// Cada um é um SVG pequeno (64x64) desenhado à mão, sem imagem nenhuma e quase sem peso. Cada estrela tem a cor e a
// "personalidade" dela. Os desenhos são estáticos (nada se mexe), para não pesar durante as chamadas.

/** Mesma lista do servidor (server/src/profile/avatars.ts). */
export const ORION_IDS = ["betelgeuse", "rigel", "bellatrix", "alnilam", "alnitak", "mintaka", "saiph", "escura"] as const;
export type OrionId = (typeof ORION_IDS)[number];

export function isOrionId(value: string): value is OrionId {
  return (ORION_IDS as readonly string[]).includes(value);
}

/** `u` é um sufixo único de cada desenho na tela: os gradientes de dois desenhos nunca compartilham id. */
interface ArtProps {
  u: string;
}

export interface OrionInfo {
  id: OrionId;
  name: string;
  /** Uma frase sobre o boneco, mostrada na escolha do avatar. */
  blurb: string;
  /** Cor marcante do boneco (realce da escolha). */
  color: string;
  Art: ComponentType<ArtProps>;
}

// ---------------------------------------------------------------------------------------------
// Peças compartilhadas: o fundo, a estrelinha e o rosto de anime.

/** Fundo do boneco: um brilho no céu na cor da estrela, com poeira de estrelas. */
function Sky({ id, inner, mid, outer }: { id: string; inner: string; mid: string; outer: string }) {
  return (
    <>
      <defs>
        <radialGradient id={`sky-${id}`} cx="32%" cy="22%" r="95%">
          <stop offset="0" stopColor={inner} />
          <stop offset="0.5" stopColor={mid} />
          <stop offset="1" stopColor={outer} />
        </radialGradient>
      </defs>
      <rect width="64" height="64" fill={`url(#sky-${id})`} />
      <g fill="#fff">
        <circle cx="9" cy="12" r="0.9" opacity="0.8" />
        <circle cx="55" cy="9" r="0.7" opacity="0.7" />
        <circle cx="57" cy="34" r="0.8" opacity="0.6" />
        <circle cx="6" cy="38" r="0.7" opacity="0.6" />
      </g>
    </>
  );
}

/** Estrelinha de 4 pontas, para enfeites. */
function Spark({ x, y, s = 1, fill = "#fff" }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 -5c.4 3.6 1.4 4.6 5 5-3.6.4-4.6 1.4-5 5-.4-3.6-1.4-4.6-5-5 3.6-.4 4.6-1.4 5-5Z"
      fill={fill}
    />
  );
}

type Mouth = "calm" | "smile" | "open" | "smirk";
type Brows = "soft" | "flat" | "fierce";

interface FaceProps {
  /** Prefixo único dos gradientes deste rosto. */
  id: string;
  /** Pele: luz e sombra. */
  skin: [string, string];
  /** Íris: parte de cima (escura) e de baixo (clara). */
  iris: [string, string];
  /** Cor dos cílios e das sobrancelhas. */
  ink: string;
  /** Cor do traço da boca e do nariz. */
  line?: string;
  /** Bochechas. */
  blush?: string;
  blushOpacity?: number;
  mouth?: Mouth;
  brows?: Brows;
  /** Brilho extra nas íris (a Estrela escura). */
  glow?: string;
  /** Traços masculinos: maxilar mais largo, olhos mais fechados, sobrancelhas grossas e pescoço largo. */
  male?: boolean;
}

/** Pescoço, rosto, olhos grandes, sobrancelhas, nariz e boca. O cabelo e as roupas são de cada boneco. */
function Face({ id, skin, iris, ink, line = "#9A3412", blush = "#FB7185", blushOpacity = 0.4, mouth = "calm", brows = "soft", glow, male = false }: FaceProps) {
  const eye = (x: number, side: -1 | 1) => (
    <g key={x}>
      {glow && <ellipse cx={x} cy="32" rx="5" ry="5.8" fill={glow} opacity="0.3" />}
      <ellipse cx={x} cy="31.6" rx={male ? 3.6 : 3.9} ry={male ? 4.2 : 4.8} fill="#fff" />
      <ellipse cx={x} cy={male ? 32.2 : 32.1} rx={male ? 3.1 : 3.3} ry={male ? 3.8 : 4.4} fill={`url(#${id}-iris)`} />
      <ellipse cx={x} cy={male ? 32.6 : 32.5} rx={male ? 1.4 : 1.5} ry={male ? 2.1 : 2.4} fill={ink} />
      <ellipse cx={x - 1} cy="29.9" rx="1.3" ry="1.5" fill="#fff" />
      <circle cx={x + 1.3} cy="34.4" r="0.65" fill="#fff" opacity="0.85" />
      {/* cílio de cima, com a pontinha para fora */}
      <path d={`M${x - 4.4} 30.6Q${x} 26 ${x + 4.4} 30.6`} fill="none" stroke={ink} strokeWidth={male ? 1.9 : 1.6} strokeLinecap="round" />
      <path d={`M${x + side * 4.3} 30.3l${side * 1.5} -1`} stroke={ink} strokeWidth="1.1" strokeLinecap="round" />
    </g>
  );

  const browPaths: Record<Brows, string> = {
    soft: "M22.5 26.4q3.4-1.8 7-.4M34.5 26q3.6-1.4 7 .4",
    flat: "M22.5 26.6h7M34.5 26.6h7",
    fierce: "M22.5 25l7 2.4M41.5 25l-7 2.4",
  };

  return (
    <>
      <defs>
        <radialGradient id={`${id}-skin`} cx="40%" cy="32%" r="80%">
          <stop offset="0" stopColor={skin[0]} />
          <stop offset="1" stopColor={skin[1]} />
        </radialGradient>
        <linearGradient id={`${id}-iris`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={iris[0]} />
          <stop offset="1" stopColor={iris[1]} />
        </linearGradient>
      </defs>
      {/* pescoço */}
      <path d={male ? "M26.500 41h11v7q-5.500 3-11 0z" : "M28 41h8v7q-4 2.600-8 0z"} fill={skin[1]} />
      {/* rosto: queixo fino, como no anime (no masculino, o maxilar é mais largo) */}
      <path
        d={male ? "M20.800 27.500C20.800 20.500 26 17 32 17s11.200 3.500 11.200 10.500c0 7.500-4.200 14.500-11.200 16C25 42 20.800 35 20.800 27.500z" : "M21 28C21 21 26 17 32 17s11 4 11 11c0 7-5 14-11 15.500C26 42 21 35 21 28z"}
        fill={`url(#${id}-skin)`}
      />
      {!male && <ellipse cx="23.500" cy="36.500" rx="2.500" ry="1.300" fill={blush} opacity={blushOpacity} />}
      {!male && <ellipse cx="40.500" cy="36.500" rx="2.500" ry="1.300" fill={blush} opacity={blushOpacity} />}
      {eye(26, -1)}
      {eye(38, 1)}
      <path d={browPaths[brows]} fill="none" stroke={ink} strokeWidth={male ? 1.6 : 0.9} strokeLinecap="round" opacity={male ? 0.85 : 0.6} />
      <path d="M32 35.700q.7.900 1.400.500" fill="none" stroke={line} strokeWidth="0.800" strokeLinecap="round" opacity="0.7" />
      {mouth === "calm" && <path d="M29.800 39.200q2.200 1.100 4.400 0" fill="none" stroke={line} strokeWidth="1.100" strokeLinecap="round" />}
      {mouth === "smile" && <path d="M29.400 38.800q2.600 2.600 5.200 0" fill="none" stroke={line} strokeWidth="1.200" strokeLinecap="round" />}
      {mouth === "open" && (
        <>
          <path d="M29.600 38.500q2.400 4.200 4.800 0z" fill="#7F1D1D" />
          <path d="M30.600 39.300h2.800" stroke="#fff" strokeWidth="0.900" strokeLinecap="round" />
        </>
      )}
      {mouth === "smirk" && (
        <>
          <path d="M29.800 39.200q3.200 2.100 5.600-.9" fill="none" stroke={line} strokeWidth="1.200" strokeLinecap="round" />
          <path d="M33.700 39.300l.7 1.700.9-1.900z" fill="#fff" />
        </>
      )}
    </>
  );
}

/** Mechas laterais, na frente do rosto (dos dois lados). */
function SideLocks({ fill }: { fill: string }) {
  return (
    <>
      <path d="M20.500 28C20 34 20.800 39.500 23.200 43.500 22.600 38 22.800 33.500 24 29.500z" fill={fill} />
      <path d="M43.500 28C44 34 43.200 39.500 40.800 43.500 41.400 38 41.200 33.500 40 29.500z" fill={fill} />
    </>
  );
}

/** Corpo (ombros) padrão: o que muda é a cor e os detalhes de cada roupa. */
const SHOULDERS = "M5 64C5 54 15 49 27 48l5 5 5-5c12 1 22 6 22 16z";

// ---------------------------------------------------------------------------------------------
// Betelgeuse: supergigante vermelha, o ombro flamejante. Pavio curto e coração quente.
function Betelgeuse({ u }: ArtProps) {
  const id = `bet-${u}`;
  return (
    <>
      <Sky id={id} inner="#FDBA74" mid="#DC2626" outer="#3F0A0A" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#B91C1C" />
          <stop offset="0.55" stopColor="#F97316" />
          <stop offset="1" stopColor="#FDE047" />
        </linearGradient>
      </defs>
      {/* cabelo em chamas, atrás */}
      <path d="M17 31L11 15l9 5 1-14 8 11 3-15 4 15 8-11 1 14 9-5-6 16z" fill={`url(#${id}-hair)`} />
      {/* jaqueta */}
      <path d={SHOULDERS} fill="#B91C1C" />
      <path d="M27 48l5 9 5-9-5 3z" fill="#FED7AA" />
      <path d="M12 56l8-5M52 56l-8-5" stroke="#FCA5A5" strokeWidth="1.400" strokeLinecap="round" opacity="0.8" />
      <circle cx="32" cy="60" r="1.100" fill="#FDE047" />
      <Face id={id} skin={["#FFEBD8", "#F7B98F"]} iris={["#7C2D12", "#FBBF24"]} ink="#4A1D0C" line="#9A3412" mouth="smirk" brows="fierce" blush="#F87171" />
      {/* franja espetada */}
      <path d="M20.500 29C18.500 17 26 12.500 32 12.500S45.500 17 43.500 29l-3-6-2.500 4.500-3-6-3 5.500-3-5.500-3 6-2.500-4.500z" fill={`url(#${id}-hair)`} />
      <path d="M24 17q8-5 16 0" fill="none" stroke="#FEF08A" strokeWidth="1.300" strokeLinecap="round" opacity="0.6" />
      <SideLocks fill="#EA580C" />
      <Spark x={50} y={24} s={0.8} fill="#FEF08A" />
    </>
  );
}

// Rigel: supergigante azul-gelo, a mais brilhante de Órion. Calma, fria e brilhante.
function Rigel({ u }: ArtProps) {
  const id = `rig-${u}`;
  return (
    <>
      <Sky id={id} inner="#E0F2FE" mid="#0EA5E9" outer="#0A1E3F" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F8FAFC" />
          <stop offset="0.6" stopColor="#BAE6FD" />
          <stop offset="1" stopColor="#7DD3FC" />
        </linearGradient>
      </defs>
      {/* cabelo longo, atrás */}
      <path d="M17.500 24C12 40 13 54 19 60l7-8-1-18zM46.500 24C52 40 51 54 45 60l-7-8 1-18z" fill={`url(#${id}-hair)`} />
      <path d="M18 18C18 10 25 7 32 7s14 3 14 11z" fill={`url(#${id}-hair)`} />
      {/* casaco com gola de gelo */}
      <path d={SHOULDERS} fill="#0369A1" />
      <path d="M22 47l-5 7q9 6 15 6t15-6l-5-7-10 8z" fill="#F0F9FF" />
      <path d="M27 48l5 6 5-6" fill="none" stroke="#7DD3FC" strokeWidth="1.200" strokeLinejoin="round" />
      <Face id={id} skin={["#FFFFFF", "#DCEBF7"]} iris={["#0C4A6E", "#38BDF8"]} ink="#0C4A6E" line="#5B7C99" blush="#93C5FD" blushOpacity={0.45} mouth="calm" brows="flat" />
      {/* franja de geada */}
      <path d="M20.500 29C18.500 16 25 11.500 32 11.500S45.500 16 43.500 29c-1-4-3-7-5.500-8-1.500 3-4 4-6.500 4s-4-1-5.500-4c-2.500 1-5 4-5.500 8z" fill={`url(#${id}-hair)`} />
      <SideLocks fill="#BAE6FD" />
      <path d="M24 16q8-5 16 0" fill="none" stroke="#fff" strokeWidth="1.300" strokeLinecap="round" opacity="0.7" />
      {/* grampo de cristal de gelo */}
      <path d="M44 15l2.500 3.500L44 22l-2.500-3.500z" fill="#E0F2FE" stroke="#38BDF8" strokeWidth="1" strokeLinejoin="round" />
      <Spark x={52} y={30} s={0.8} fill="#7DD3FC" />
    </>
  );
}

// Bellatrix: "a guerreira". Rabo de cavalo, tiara alada e olhar decidido.
function Bellatrix({ u }: ArtProps) {
  const id = `bel-${u}`;
  return (
    <>
      <Sky id={id} inner="#C7D2FE" mid="#4F46E5" outer="#1A1747" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366F1" />
          <stop offset="1" stopColor="#1E1B4B" />
        </linearGradient>
      </defs>
      {/* rabo de cavalo */}
      <path d="M40 15C54 9 60 24 55 38c-1 7 2 12-2 18-1-8-5-12-9-19z" fill={`url(#${id}-hair)`} />
      <path d="M18 24C18 12 25 8 32 8s14 4 14 16z" fill={`url(#${id}-hair)`} />
      {/* armadura */}
      <path d={SHOULDERS} fill="#4338CA" />
      <path d="M5 64c0-6 3-10 8-12l6 6-4 6zM59 64c0-6-3-10-8-12l-6 6 4 6z" fill="#A5B4FC" />
      <path d="M27 48l5 6 5-6" fill="none" stroke="#C7D2FE" strokeWidth="1.400" strokeLinejoin="round" />
      <Spark x={32} y={59} s={0.9} fill="#E0E7FF" />
      <Face id={id} skin={["#FFF1E6", "#F3C9A8"]} iris={["#312E81", "#A78BFA"]} ink="#1E1B4B" line="#9A3412" mouth="calm" brows="fierce" blush="#FDA4AF" blushOpacity={0.3} />
      {/* franja */}
      <path d="M20.500 29C18.500 17 25 12.500 32 12.500S45.500 17 43.500 29c-1.500-3-4-5.500-7.500-6.500-2 2.500-5.500 3.500-9 2.500-2.500 1-5 2.500-6.500 4z" fill={`url(#${id}-hair)`} />
      <SideLocks fill="#4338CA" />
      {/* tiara com asas */}
      <path d="M20.500 22Q32 12.500 43.500 22" fill="none" stroke="#CBD5E1" strokeWidth="2.200" strokeLinecap="round" />
      <path d="M20.500 21l-9-8 2 8-5-1 9 7zM43.500 21l9-8-2 8 5-1-9 7z" fill="#E0E7FF" stroke="#A5B4FC" strokeWidth="0.600" strokeLinejoin="round" />
      <circle cx="32" cy="16.200" r="1.800" fill="#38BDF8" stroke="#E0F2FE" strokeWidth="0.800" />
    </>
  );
}

// Alnilam: o fio de pérolas, no centro do Cinturão. Delicada, de brilho perolado e olhos de água.
function Alnilam({ u }: ArtProps) {
  const id = `aln-${u}`;
  return (
    <>
      <Sky id={id} inner="#CFFAFE" mid="#0891B2" outer="#082F49" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#99F6E4" />
        </linearGradient>
      </defs>
      {/* cabelo em corte chanel, atrás */}
      <path d="M16.500 26C13 38 15 48 22 51l3-11-1-12zM47.500 26C51 38 49 48 42 51l-3-11 1-12z" fill={`url(#${id}-hair)`} />
      <path d="M18 20C18 10 25 7 32 7s14 3 14 13z" fill={`url(#${id}-hair)`} />
      {/* vestido e colar de pérolas */}
      <path d={SHOULDERS} fill="#0E7490" />
      <path d="M22 48q10 9 20 0" fill="none" stroke="#CFFAFE" strokeWidth="1" opacity="0.5" />
      <g fill="#fff" stroke="#A5F3FC" strokeWidth="0.500">
        <circle cx="23.500" cy="49.600" r="1.500" />
        <circle cx="26.600" cy="52" r="1.500" />
        <circle cx="30.200" cy="53.400" r="1.500" />
        <circle cx="33.800" cy="53.400" r="1.500" />
        <circle cx="37.400" cy="52" r="1.500" />
        <circle cx="40.500" cy="49.600" r="1.500" />
      </g>
      <Face id={id} skin={["#FFF7F0", "#F6D2BD"]} iris={["#0E7490", "#67E8F9"]} ink="#134E4A" line="#B45309" mouth="smile" brows="soft" blush="#FDA4AF" blushOpacity={0.5} />
      {/* franja reta */}
      <path d="M20.500 29C18.500 16 25 11.500 32 11.500S45.500 16 43.500 29c-1-3-2.500-5-4.500-6-2 1.500-4.500 2-7 2s-5-.5-7-2c-2 1-3.500 3-4.500 6z" fill={`url(#${id}-hair)`} />
      <SideLocks fill="#CCFBF1" />
      <path d="M24 16q8-5 16 0" fill="none" stroke="#fff" strokeWidth="1.300" strokeLinecap="round" opacity="0.8" />
      {/* presilhas de pérola */}
      <circle cx="21" cy="21" r="2.100" fill="#fff" stroke="#67E8F9" strokeWidth="0.800" />
      <circle cx="43" cy="21" r="2.100" fill="#fff" stroke="#67E8F9" strokeWidth="0.800" />
    </>
  );
}

// Alnitak: a mística do Cinturão, de capuz, com estrelas companheiras.
function Alnitak({ u }: ArtProps) {
  const id = `alk-${u}`;
  return (
    <>
      <Sky id={id} inner="#DDD6FE" mid="#7C3AED" outer="#1E0B4B" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F5F3FF" />
          <stop offset="1" stopColor="#A78BFA" />
        </linearGradient>
      </defs>
      {/* capuz */}
      <path d="M9 64C7 40 12 13 32 9c20 4 25 31 23 55z" fill="#5B21B6" />
      <path d="M17 36C15 19 24 14 32 14s17 5 15 22c-1 8-7 14-15 14s-14-6-15-14z" fill="#2E1065" />
      {/* manto */}
      <path d="M5 64c0-10 8-15 20-16l7 6 7-6c12 1 20 6 20 16z" fill="#6D28D9" />
      <path d="M25 48l7 6 7-6" fill="none" stroke="#C4B5FD" strokeWidth="1.300" strokeLinejoin="round" />
      <Spark x={32} y={57} s={1.100} fill="#FDE68A" />
      <Face id={id} skin={["#FFF4F8", "#E9CFE0"]} iris={["#4C1D95", "#C4B5FD"]} ink="#2E1065" line="#9D174D" mouth="calm" brows="soft" blush="#F0ABFC" blushOpacity={0.4} glow="#DDD6FE" />
      {/* franja espiando do capuz */}
      <path d="M20.500 28C21 20 26 16.500 32 16.500S43 20 43.500 28c-1.500-2.500-3.500-4.500-6-5.500-1.500 2.500-3.500 3-5.500 3s-4-.5-5.500-3c-2.500 1-4.500 3-6 5.500z" fill={`url(#${id}-hair)`} />
      <Spark x={11} y={22} s={0.8} fill="#FDE68A" />
      <Spark x={54} y={17} s={0.6} fill="#fff" />
      <Spark x={53} y={40} s={0.7} fill="#DDD6FE" />
    </>
  );
}

// Mintaka: a exploradora, na ponta do Cinturão. Boné, óculos de aventura e muita curiosidade.
function Mintaka({ u }: ArtProps) {
  const id = `min-${u}`;
  return (
    <>
      <Sky id={id} inner="#99F6E4" mid="#0D9488" outer="#052E2B" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2DD4BF" />
          <stop offset="1" stopColor="#0F766E" />
        </linearGradient>
      </defs>
      {/* cabelo curto, atrás */}
      <path d="M17 24C14 34 16 42 21 45l3-10-1-9zM47 24C50 34 48 42 43 45l-3-10 1-9z" fill={`url(#${id}-hair)`} />
      {/* colete de exploradora */}
      <path d={SHOULDERS} fill="#115E59" />
      <path d="M27 48l5 6 5-6-5 2z" fill="#CCFBF1" />
      <path d="M20 52l6 12M44 52l-6 12" stroke="#5EEAD4" strokeWidth="1.400" strokeLinecap="round" />
      <circle cx="32" cy="58" r="1.200" fill="#FDE68A" />
      <Face id={id} skin={["#FFF0E2", "#F1BE9B"]} iris={["#064E3B", "#6EE7B7"]} ink="#134E4A" line="#9A3412" mouth="open" brows="soft" blush="#FB7185" blushOpacity={0.45} />
      {/* mechas sob o boné */}
      <path d="M21 25l2.500 7 1-7zM27 25l2 5 2-5zM40.500 25l-2.500 7-1-7z" fill={`url(#${id}-hair)`} />
      <SideLocks fill="#14B8A6" />
      {/* boné */}
      <path d="M19 25C19 12 45 12 45 25z" fill="#0D9488" />
      <path d="M17 25h30q-2 3.500-15 3.500T17 25z" fill="#0F766E" />
      <path d="M32 13.500v11" stroke="#5EEAD4" strokeWidth="0.800" opacity="0.5" />
      <g fill="#0F3D3E" stroke="#5EEAD4" strokeWidth="1.300">
        <circle cx="25.500" cy="19.500" r="3.500" />
        <circle cx="38.500" cy="19.500" r="3.500" />
      </g>
      <path d="M29 19.500h6" stroke="#5EEAD4" strokeWidth="1.300" />
      <circle cx="24.300" cy="18.300" r="1" fill="#CCFBF1" />
      <circle cx="37.300" cy="18.300" r="1" fill="#CCFBF1" />
    </>
  );
}

// Saiph: o pé de Órion, de brilho ultravioleta. Travessa, de cabelo espetado e sorriso de lado.
function Saiph({ u }: ArtProps) {
  const id = `sai-${u}`;
  return (
    <>
      <Sky id={id} inner="#F5D0FE" mid="#A21CAF" outer="#2E0A45" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#581C87" />
          <stop offset="0.6" stopColor="#C026D3" />
          <stop offset="1" stopColor="#F0ABFC" />
        </linearGradient>
      </defs>
      {/* cabelo espetado, atrás */}
      <path d="M16.500 30L10 15l10 4-1-13 8 9 5-13 4 13 9-9-1 13 10-4-7 15z" fill={`url(#${id}-hair)`} />
      {/* moletom e cachecol */}
      <path d={SHOULDERS} fill="#7E22CE" />
      <path d="M17 48q15 9 30 0v6q-15 9-30 0z" fill="#F0ABFC" />
      <path d="M24 51.500v7M32 53v7M40 51.500v7" stroke="#A21CAF" strokeWidth="1.800" strokeLinecap="round" />
      <Face id={id} skin={["#FFF6FB", "#EBCDE5"]} iris={["#581C87", "#F0ABFC"]} ink="#3B0764" line="#86198F" mouth="smirk" brows="fierce" blush="#F472B6" blushOpacity={0.5} />
      {/* franja desalinhada */}
      <path d="M20.500 29C18.500 17 26 12.500 33 12.500S45.500 17 43.500 29l-2.500-5-2 4-3.500-7-2.500 5-3.500-6-2.500 6-3.500-5z" fill={`url(#${id}-hair)`} />
      <SideLocks fill="#A21CAF" />
      <path d="M24 17q8-5 16 0" fill="none" stroke="#FAE8FF" strokeWidth="1.300" strokeLinecap="round" opacity="0.6" />
      <Spark x={50} y={23} s={0.8} fill="#FDE68A" />
    </>
  );
}

// Estrela escura: metade homem, metade mulher. Os dois de cabelo e roupa pretos, com um buraco negro por trás
// (disco de luz e anel de lente gravitacional). A mulher (lado direito) é desenhada inteira; o homem (lado esquerdo)
// vem por cima, recortado no meio, com os dois lados se encontrando na linha do nariz.
function Escura({ u }: ArtProps) {
  const id = `esc-${u}`;
  const disk = "rotate(-16 32 28)";
  const skin: [string, string] = ["#F8ECF4", "#D7C2D8"];
  const iris: [string, string] = ["#1E1B4B", "#A78BFA"];
  return (
    <>
      <defs>
        <radialGradient id={`${id}-sky`} cx="50%" cy="44%" r="75%">
          <stop offset="0" stopColor="#000000" />
          <stop offset="0.55" stopColor="#07031A" />
          <stop offset="1" stopColor="#1B0B3F" />
        </radialGradient>
        <linearGradient id={`${id}-disk`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7C3AED" stopOpacity="0.1" />
          <stop offset="0.25" stopColor="#F97316" />
          <stop offset="0.5" stopColor="#FFF7ED" />
          <stop offset="0.75" stopColor="#F97316" />
          <stop offset="1" stopColor="#7C3AED" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1B1733" />
          <stop offset="0.45" stopColor="#07060F" />
          <stop offset="1" stopColor="#000000" />
        </linearGradient>
        <clipPath id={`${id}-left`}>
          <rect x="0" y="0" width="32" height="64" />
        </clipPath>
        <clipPath id={`${id}-right`}>
          <rect x="31.700" y="0" width="32.300" height="64" />
        </clipPath>
      </defs>
      <rect width="64" height="64" fill={`url(#${id}-sky)`} />
      {/* poeira de estrelas sendo puxada para o centro */}
      <g fill="#fff">
        <circle cx="8" cy="10" r="0.8" opacity="0.8" />
        <circle cx="56" cy="8" r="0.7" opacity="0.7" />
        <circle cx="58" cy="38" r="0.8" opacity="0.6" />
        <circle cx="5" cy="40" r="0.7" opacity="0.6" />
        <circle cx="14" cy="52" r="0.6" opacity="0.5" />
      </g>
      {/* disco de acreção, atrás das duas metades */}
      <g transform={disk} fill="none">
        <ellipse cx="32" cy="28" rx="30" ry="9.500" stroke="#7C3AED" strokeWidth="7" opacity="0.28" />
        <ellipse cx="32" cy="28" rx="30" ry="9.500" stroke="#F97316" strokeWidth="3.600" opacity="0.6" />
        <ellipse cx="32" cy="28" rx="30" ry="9.500" stroke={`url(#${id}-disk)`} strokeWidth="2.200" />
      </g>

      {/* ---- lado direito: ela (cabelo longo, olhos grandes) ---- */}
      <g clipPath={`url(#${id}-right)`}>
        <path d="M16 26C10 40 11 54 17 63l9-8-2-26zM48 26C54 40 53 54 47 63l-9-8 2-26z" fill={`url(#${id}-hair)`} />
        <path d="M17 18C17 9 24 6 32 6s15 3 15 12z" fill={`url(#${id}-hair)`} />
        <path d="M48 26C54 40 53 54 47 63" fill="none" stroke="#8B5CF6" strokeWidth="0.800" strokeLinecap="round" opacity="0.7" />
        <path d={SHOULDERS} fill="#0A0A12" />
        <path d="M59 64c0-10-10-15-22-16" fill="none" stroke="#6D28D9" strokeWidth="0.900" opacity="0.8" />
        <path d="M24 47l3 9 5-3 5 3 3-9-8 5z" fill="#14121F" stroke="#4C1D95" strokeWidth="0.800" strokeLinejoin="round" />
        <Face id={`${id}-f`} skin={skin} iris={iris} ink="#05030F" line="#7C3A6B" mouth="calm" brows="flat" blush="#C084FC" blushOpacity={0.25} glow="#C4B5FD" />
        <path d="M20.500 29C18.500 16 25 11.500 32 11.500S45.500 16 43.500 29c-1.500-3-4-5.500-7.500-6.500-2 2.500-5.500 3.500-9 2.500-2.500 1-5 2.500-6.500 4z" fill={`url(#${id}-hair)`} />
        <path d="M20.500 28C20 34 20.800 39.500 23.200 43.500 22.600 38 22.800 33.500 24 29.500zM43.500 28C44 34 43.200 39.500 40.800 43.500 41.400 38 41.200 33.500 40 29.500z" fill="#07060F" />
        <path d="M24 16q8-5 16 0" fill="none" stroke="#A78BFA" strokeWidth="1.200" strokeLinecap="round" opacity="0.6" />
      </g>

      {/* ---- lado esquerdo: ele (cabelo curto bagunçado, maxilar marcado, ombros largos) ---- */}
      <g clipPath={`url(#${id}-left)`}>
        <path d="M17.500 22C15 31 16.500 38 21 42l3-9-1-9z" fill={`url(#${id}-hair)`} />
        <path d="M17 20C17 9 24 6 32 6s15 3 15 14z" fill={`url(#${id}-hair)`} />
        <path d="M2 64C2 54 14 49 26 48l6 5 6-5c12 1 26 6 26 16z" fill="#0A0A12" />
        <path d="M2 64C2 54 14 49 26 48" fill="none" stroke="#6D28D9" strokeWidth="0.900" opacity="0.8" />
        <path d="M23 47l4 8 5-2 5 2 4-8-9 6z" fill="#14121F" stroke="#4C1D95" strokeWidth="0.800" strokeLinejoin="round" />
        <path d="M32 53v11" stroke="#312E81" strokeWidth="0.900" />
        <Face id={`${id}-m`} male skin={skin} iris={iris} ink="#05030F" line="#7C3A6B" mouth="calm" brows="flat" blushOpacity={0} glow="#C4B5FD" />
        <path d="M20.800 29C18.500 16.500 25 11 32 11s13.500 5.500 11.200 18l-2.200-6-2.800 3.800-2.700-6.800-3 5.800-3-5.800-2.700 5-2.200-4.500z" fill={`url(#${id}-hair)`} />
        <path d="M20.800 28l.6 8.500 2-7zM43.200 28l-.6 8.500-2-7z" fill="#07060F" />
        <path d="M23 16.500q9-5.500 18 0" fill="none" stroke="#A78BFA" strokeWidth="1.200" strokeLinecap="round" opacity="0.6" />
      </g>
      {/* gola e brilho da estrela no meio */}
      <Spark x={32} y={59} s={0.9} fill="#EDE9FE" />
    </>
  );
}

export const ORION: readonly OrionInfo[] = [
  { id: "betelgeuse", name: "Betelgeuse", blurb: "Supergigante vermelha, o ombro flamejante de Órion.", color: "#F97316", Art: Betelgeuse },
  { id: "rigel", name: "Rigel", blurb: "Supergigante azul-gelo, a mais brilhante de Órion.", color: "#38BDF8", Art: Rigel },
  { id: "bellatrix", name: "Bellatrix", blurb: "A guerreira, o outro ombro de Órion.", color: "#818CF8", Art: Bellatrix },
  { id: "alnilam", name: "Alnilam", blurb: "O fio de pérolas, no centro do Cinturão.", color: "#22D3EE", Art: Alnilam },
  { id: "alnitak", name: "Alnitak", blurb: "A mística do Cinturão, com suas estrelas companheiras.", color: "#A78BFA", Art: Alnitak },
  { id: "mintaka", name: "Mintaka", blurb: "A exploradora, na ponta do Cinturão.", color: "#2DD4BF", Art: Mintaka },
  { id: "saiph", name: "Saiph", blurb: "A travessa de brilho ultravioleta, no pé de Órion.", color: "#E879F9", Art: Saiph },
  { id: "escura", name: "Estrela escura", blurb: "Metade homem, metade mulher: cabelo e roupa pretos, com um buraco negro às costas.", color: "#8B5CF6", Art: Escura },
];

export function orionInfo(id: OrionId): OrionInfo {
  return ORION.find((o) => o.id === id) ?? ORION[0];
}
