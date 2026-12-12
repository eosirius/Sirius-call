import { createContext, useContext, type ComponentType } from "react";

// Os bonecos do Sirius-call: sete estrelas de Órion e a "Estrela escura", todos em estilo anime.
// Cada um é um SVG pequeno (64x64) desenhado à mão, sem imagem nenhuma e quase sem peso. Cada estrela tem a cor e a
// "personalidade" dela. Os desenhos são estáticos (nada se mexe), para não pesar durante as chamadas.

/**
 * Modo "recortado": com `true` o desenho sai sem o fundo de céu, o anel de luz e a vinheta (só o boneco, de cabelo a ombros),
 * para as figurinhas (components/stickers). Nos retratos normais continua `false`.
 */
export const BareContext = createContext(false);

/** Mesma lista do servidor (server/src/profile/avatars.ts). */
export const ORION_IDS = ["betelgeuse", "rigel", "bellatrix", "alnilam", "alnitak", "mintaka", "saiph", "escura", "meissa", "hatysa", "tabit"] as const;
export type OrionId = (typeof ORION_IDS)[number];

export function isOrionId(value: string): value is OrionId {
  return (ORION_IDS as readonly string[]).includes(value);
}

/** `u` é um sufixo único de cada desenho na tela: os gradientes de dois desenhos nunca compartilham id. */
interface ArtProps {
  u: string;
}

/** Em qual aba do seletor o boneco aparece. */
export type AvatarGender = "feminino" | "masculino";

export interface OrionInfo {
  id: OrionId;
  gender: AvatarGender;
  name: string;
  /** Uma frase sobre o boneco, mostrada na escolha do avatar. */
  blurb: string;
  /** Cor marcante do boneco (realce da escolha). */
  color: string;
  Art: ComponentType<ArtProps>;
}

// ---------------------------------------------------------------------------------------------
// Peças compartilhadas: o fundo, a estrelinha e o rosto de anime.

/** Fundo do boneco: céu noturno escuro, um brilho suave na cor da estrela e um anel fino de luz, como nos retratos de anime. */
function Sky({ id, inner, mid, outer }: { id: string; inner: string; mid: string; outer: string }) {
  if (useContext(BareContext)) return null;
  return (
    <>
      <defs>
        <radialGradient id={`sky-${id}`} cx="30%" cy="20%" r="100%">
          <stop offset="0" stopColor={mid} stopOpacity="0.85" />
          <stop offset="0.55" stopColor={outer} />
          <stop offset="1" stopColor="#03020A" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" fill="#03020A" />
      <rect width="64" height="64" fill={`url(#sky-${id})`} />
      <g fill="#fff">
        <circle cx="9" cy="12" r="0.8" opacity="0.85" />
        <circle cx="55" cy="9" r="0.7" opacity="0.75" />
        <circle cx="57" cy="34" r="0.7" opacity="0.6" />
        <circle cx="6" cy="38" r="0.6" opacity="0.6" />
        <circle cx="14" cy="5" r="0.5" opacity="0.5" />
        <circle cx="50" cy="22" r="0.5" opacity="0.5" />
      </g>
      <circle cx="32" cy="32" r="30.200" fill="none" stroke={inner} strokeWidth="1.400" opacity="0.9" />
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
      <ellipse cx={x} cy="31.6" rx={male ? 3.5 : 3.9} ry={male ? 3.7 : 4.8} fill="#fff" />
      <ellipse cx={x} cy={male ? 32.4 : 32.1} rx={male ? 3.0 : 3.3} ry={male ? 3.4 : 4.4} fill={`url(#${id}-iris)`} />
      <ellipse cx={x} cy={male ? 32.7 : 32.5} rx={male ? 1.4 : 1.5} ry={male ? 1.9 : 2.4} fill={ink} />
      <ellipse cx={x - 1} cy="29.9" rx="1.3" ry="1.5" fill="#fff" />
      <circle cx={x + 1.3} cy="34.4" r="0.65" fill="#fff" opacity="0.85" />
      <circle cx={x + 2} cy="33" r="0.35" fill="#fff" opacity="0.7" />
      <path d={`M${x - 3.2} 33.6Q${x} 37.2 ${x + 3.2} 33.6`} fill="none" stroke={iris[1]} strokeWidth="0.6" strokeLinecap="round" opacity="0.5" />
      {/* cílio de cima, com a pontinha para fora */}
      <path d={`M${x - 4.4} 30.6Q${x} 26 ${x + 4.4} 30.6`} fill="none" stroke={ink} strokeWidth={male ? 2.3 : 1.9} strokeLinecap="round" />
      <path d={`M${x + side * 4.3} 30.3l${side * 1.5} ${male ? 0.8 : -1}`} stroke={ink} strokeWidth="1.2" strokeLinecap="round" />
    </g>
  );

  // Rosto masculino: maxilar angular e queixo reto; feminino: queixo fino.
  const facePath = male
    ? "M20.800 27C20.800 20.500 26 17 32 17s11.200 3.500 11.200 10c0 4.500-.8 8-2.800 10.800L37.500 43h-11l-2.900-5.200C21.600 35 20.800 31.500 20.800 27z"
    : "M21 28C21 21 26 17 32 17s11 4 11 11c0 7-5 14-11 15.500C26 42 21 35 21 28z";

  const browPaths: Record<Brows, string> = {
    soft: "M22.5 26.4q3.4-1.8 7-.4M34.5 26q3.6-1.4 7 .4",
    flat: male ? "M22.2 26.2l7.4 1M41.8 26.2l-7.4 1" : "M22.5 26.6h7M34.5 26.6h7",
    fierce: "M22.5 25l7 2.4M41.5 25l-7 2.4",
  };

  return (
    <>
      <defs>
        {/* íris em dois tons com a divisão dura (sombra da pálpebra em cima), como no cel anime */}
        <linearGradient id={`${id}-iris`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={iris[0]} />
          <stop offset="0.5" stopColor={iris[0]} />
          <stop offset="0.5" stopColor={iris[1]} />
          <stop offset="1" stopColor={iris[1]} />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <path d={facePath} />
        </clipPath>
      </defs>
      {/* pescoço */}
      <path d={male ? "M25.500 41h13v8q-6.500 3-13 0z" : "M28 41h8v7q-4 2.600-8 0z"} fill={skin[1]} stroke={ink} strokeWidth="0.5" strokeOpacity="0.5" />
      {/* rosto: pele chapada com contorno fino e sombras de bordas duras (2D) */}
      <path d={facePath} fill={skin[0]} />
      <g clipPath={`url(#${id}-clip)`} fill={skin[1]}>
        {/* sombra da franja na testa, com a borda recortada */}
        <path d="M18 15h28v10.500l-3-1.500-3 2.500-3-2.500-3 2.500-3-2.500-3 2.500-3-2.500-3 2.500-3-1.500z" opacity="0.8" />
        {/* sombra do lado direito do rosto e embaixo do queixo */}
        <path d="M43.500 24c0 8-3 15-7 19.500l-2.500-.5c4-4 6-11 5.500-19z" opacity="0.7" />
        <path d="M24 41.500q8 3.500 16 0v4H24z" opacity="0.75" />
      </g>
      <path d={facePath} fill="none" stroke={ink} strokeWidth="0.7" strokeOpacity="0.55" strokeLinejoin="round" />
      {!male && <ellipse cx="23.500" cy="36.500" rx="2.500" ry="1.300" fill={blush} opacity={blushOpacity * 0.6} />}
      {!male && <ellipse cx="40.500" cy="36.500" rx="2.500" ry="1.300" fill={blush} opacity={blushOpacity * 0.6} />}
      {eye(26, -1)}
      {eye(38, 1)}
      <path d={browPaths[brows]} fill="none" stroke={ink} strokeWidth={male ? 1.8 : 1.1} strokeLinecap="round" opacity={male ? 0.95 : 0.75} />
      <path d="M32 35.200q.8 1.300 1.700.6" fill="none" stroke={line} strokeWidth={male ? 1 : 0.8} strokeLinecap="round" opacity="0.7" />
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
/** Ombros masculinos: mais largos. */
const SHOULDERS_M = "M2 64C2 54 14 49 26 48l6 5 6-5c12 1 26 6 26 16z";

/** Mechas finas de cabelo (claras e escuras) e uma vinheta escura embaixo, por cima do desenho: o ar de retrato de anime. */
function styled(Art: ComponentType<ArtProps>, strands: boolean): ComponentType<ArtProps> {
  return function Styled({ u }: ArtProps) {
    const id = `sty-${u}`;
    const bare = useContext(BareContext);
    return (
      <>
        <Art u={u} />
        {strands && (
          <g fill="none" strokeLinecap="round">
            <path d="M32 9q-7 3-10 14M32 9q-2 6-4 15M32 9q3 6 3 15M32 9q7 3 10 14M28 10q-6 6-6 15M36 10q6 6 6 15" stroke="#000" strokeWidth="0.55" opacity="0.32" />
            <path d="M30 10q-6 4-8 12M34 10q5 4 7 12M29.500 11q-2 5-2.500 11M35 11q3 5 3 10" stroke="#fff" strokeWidth="0.45" opacity="0.2" />
            <path d="M19.500 24q-.8 8 1.500 14M44.500 24q.8 8-1.500 14" stroke="#fff" strokeWidth="0.45" opacity="0.2" />
          </g>
        )}
        {!bare && (
          <>
            <defs>
              <linearGradient id={`${id}-vig`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0.55" stopColor="#000" stopOpacity="0" />
                <stop offset="1" stopColor="#000" stopOpacity="0.55" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" fill={`url(#${id}-vig)`} />
          </>
        )}
      </>
    );
  };
}

// ---------------------------------------------------------------------------------------------
// Betelgeuse: supergigante vermelha, o ombro flamejante. Rapaz de pavio curto e coração quente.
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
      <path d={SHOULDERS_M} fill="#B91C1C" />
      <path d="M26 48l6 10 6-10-6 3z" fill="#FED7AA" />
      <path d="M10 57l9-6M54 57l-9-6" stroke="#FCA5A5" strokeWidth="1.400" strokeLinecap="round" opacity="0.8" />
      <circle cx="32" cy="61" r="1.100" fill="#FDE047" />
      <Face id={id} male skin={["#FFEBD8", "#F7B98F"]} iris={["#7C2D12", "#FBBF24"]} ink="#4A1D0C" line="#9A3412" mouth="smirk" brows="fierce" blushOpacity={0} />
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

// Estrela escura: o rapaz de cabelo preto bagunçado e olhos azuis, de jaqueta preta de gola alta, dentro de um aro
// violeta de luz, com céu estrelado e um buraco negro (disco de luz e sombra) ao fundo. É o retrato do GabrielT da
// imagem de referência do tema Escuro.
function Escura({ u }: ArtProps) {
  const id = `esc-${u}`;
  const bare = useContext(BareContext);
  return (
    <>
      <defs>
        <radialGradient id={`${id}-sky`} cx="50%" cy="44%" r="75%">
          <stop offset="0" stopColor="#0B0A2A" />
          <stop offset="0.6" stopColor="#060418" />
          <stop offset="1" stopColor="#000000" />
        </radialGradient>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#262345" />
          <stop offset="0.45" stopColor="#07060F" />
          <stop offset="1" stopColor="#000000" />
        </linearGradient>
        <radialGradient id={`${id}-orb`} cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.45" stopColor="#C4B5FD" />
          <stop offset="1" stopColor="#7C3AED" stopOpacity="0" />
        </radialGradient>
      </defs>
      {!bare && (
        <>
          <rect width="64" height="64" fill={`url(#${id}-sky)`} />
          {/* estrelas e a sombra do buraco negro, à esquerda */}
          <g fill="#fff">
            <circle cx="9" cy="10" r="0.7" opacity="0.8" />
            <circle cx="55" cy="12" r="0.8" opacity="0.7" />
            <circle cx="57" cy="40" r="0.6" opacity="0.6" />
            <circle cx="13" cy="24" r="0.6" opacity="0.5" />
          </g>
          <circle cx="9" cy="40" r="8" fill="#000" />
          <ellipse cx="9" cy="40" rx="13" ry="3" fill="none" stroke="#F97316" strokeWidth="1" opacity="0.55" transform="rotate(-18 9 40)" />
          {/* aro violeta de luz */}
          <circle cx="32" cy="32" r="29" fill="none" stroke="#7C3AED" strokeWidth="4" opacity="0.25" />
          <circle cx="32" cy="32" r="29" fill="none" stroke="#A78BFA" strokeWidth="1.600" opacity="0.95" />
        </>
      )}
      {/* cabelo: atrás, com um fio solto no alto */}
      <path d="M17.500 22C15 31 16.500 38 21 42l3-9-1-9z" fill={`url(#${id}-hair)`} />
      <path d="M17 20C17 9 24 6 32 6s15 3 15 14z" fill={`url(#${id}-hair)`} />
      <path d="M31 7.500q1.500-4 4-2.500" fill="none" stroke="#07060F" strokeWidth="1.300" strokeLinecap="round" />
      {/* jaqueta preta de gola alta, com friso violeta */}
      <path d={SHOULDERS_M} fill="#08080F" />
      <path d="M2 64C2 54 14 49 26 48" fill="none" stroke="#7C5CF0" strokeWidth="0.900" opacity="0.8" />
      <path d="M62 64C62 54 50 49 38 48" fill="none" stroke="#7C5CF0" strokeWidth="0.900" opacity="0.8" />
      <path d="M23 46.500l3 9 6-2 6 2 3-9-9 5z" fill="#14121F" stroke="#4C1D95" strokeWidth="0.800" strokeLinejoin="round" />
      <path d="M32 53v11" stroke="#4C1D95" strokeWidth="0.900" />
      <Face id={id} male skin={["#F6E3D6", "#D9B49C"]} iris={["#0B1A6B", "#60A5FA"]} ink="#05030F" line="#7A4A3A" mouth="calm" brows="flat" blushOpacity={0} glow="#93C5FD" />
      {/* franja bagunçada e mechas sobre a testa */}
      <path d="M20.800 29C18.500 16.500 25 11 32 11s13.500 5.500 11.200 18l-2.200-6-2.800 3.800-2.700-6.800-3 5.800-3-5.800-2.700 5-2.200-4.500z" fill={`url(#${id}-hair)`} />
      <path d="M20.800 28l.6 8.500 2-7zM43.200 28l-.6 8.500-2-7z" fill="#07060F" />
      <path d="M23 16.500q9-5.500 18 0" fill="none" stroke="#A78BFA" strokeWidth="1.200" strokeLinecap="round" opacity="0.6" />
      <path d="M26 14q-1.500 4-1 8M38 14q1.500 4 1 8" fill="none" stroke="#A78BFA" strokeWidth="0.700" strokeLinecap="round" opacity="0.5" />
      {/* a pequena espiral de luz no ombro */}
      <circle cx="50" cy="50" r="5" fill={`url(#${id}-orb)`} />
      <circle cx="50" cy="50" r="2.600" fill="none" stroke="#EDE9FE" strokeWidth="0.800" opacity="0.9" />
      <Spark x={50} y={50} s={0.6} fill="#FFFFFF" />
    </>
  );
}

// Meissa: a cabeça de Órion. Rapaz de cabelo azul-petróleo bagunçado e olhos verdes, de jaqueta escura com gola ciano.
function Meissa({ u }: ArtProps) {
  const id = `mei-${u}`;
  return (
    <>
      <Sky id={id} inner="#2DD4BF" mid="#0F766E" outer="#042F2E" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#134E4A" />
          <stop offset="0.5" stopColor="#042F2E" />
          <stop offset="1" stopColor="#01110F" />
        </linearGradient>
      </defs>
      <path d="M17.500 22C15 31 16.500 38 21 42l3-9-1-9z" fill={`url(#${id}-hair)`} />
      <path d="M17 20C17 9 24 6 32 6s15 3 15 14z" fill={`url(#${id}-hair)`} />
      <path d={SHOULDERS_M} fill="#0B1F20" />
      <path d="M2 64C2 54 14 49 26 48" fill="none" stroke="#2DD4BF" strokeWidth="0.9" opacity="0.8" />
      <path d="M62 64C62 54 50 49 38 48" fill="none" stroke="#2DD4BF" strokeWidth="0.9" opacity="0.8" />
      <path d="M23 47l4 8 5-2 5 2 4-8-9 6z" fill="#0B3B38" stroke="#0F766E" strokeWidth="0.800" strokeLinejoin="round" />
      <path d="M32 53v11" stroke="#0F766E" strokeWidth="0.900" />
      <Face id={id} male skin={["#FFEFE2", "#E8BFA3"]} iris={["#064E3B", "#6EE7B7"]} ink="#05030F" line="#8A4B3A" mouth="calm" brows="flat" blushOpacity={0} />
      {/* franja bagunçada */}
      <path d="M20.800 29C18.500 16.500 25 11 32 11s13.500 5.500 11.200 18l-2.200-6-2.800 3.800-2.700-6.800-3 5.800-3-5.800-2.700 5-2.200-4.500z" fill={`url(#${id}-hair)`} />
      <path d="M20.800 28l.6 8.500 2-7zM43.200 28l-.6 8.500-2-7z" fill="#042F2E" />
      <path d="M23 16.500q9-5.500 18 0" fill="none" stroke="#5EEAD4" strokeWidth="1.200" strokeLinecap="round" opacity="0.6" />
      <path d="M26 14q-1.500 4-1 8M38 14q1.500 4 1 8" fill="none" stroke="#5EEAD4" strokeWidth="0.700" strokeLinecap="round" opacity="0.5" />
    </>
  );
}

// Hatysa: a espada de Órion. Rapaz de cabelo prateado e olhos vermelhos, sério, de sobretudo cinza e camisa branca.
function Hatysa({ u }: ArtProps) {
  const id = `hat-${u}`;
  return (
    <>
      <Sky id={id} inner="#E2E8F0" mid="#64748B" outer="#0F172A" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#B6C2D4" />
        </linearGradient>
      </defs>
      <path d="M17.500 21C15 30 17 38 21 41l3-9-1-9z" fill={`url(#${id}-hair)`} />
      <path d="M17 20C17 9 24 6 32 6s15 3 15 14z" fill={`url(#${id}-hair)`} />
      <path d={SHOULDERS_M} fill="#334155" />
      <path d="M24 47l4 17h8l4-17-8 5z" fill="#F8FAFC" />
      <path d="M2 64C2 54 14 49 26 48l-2 16zM62 64c0-10-12-15-24-16l2 16z" fill="#1E293B" />
      <path d="M32 52l-2 4 2 2 2-2z" fill="#DC2626" />
      <Face id={id} male skin={["#FFF3EA", "#EBC9B5"]} iris={["#7F1D1D", "#FB7185"]} ink="#1E293B" line="#8A4B3A" mouth="calm" brows="fierce" blushOpacity={0} />
      {/* franja repartida para o lado */}
      <path d="M20.800 29C18.500 16 26 11 33 11c8 0 12 6 10.200 18-1-4-3-6.500-6-7.500-3 3-8 3.500-12 1.500-1.800 1-3 3-4.200 6z" fill={`url(#${id}-hair)`} />
      <path d="M20.800 28l.6 8.500 2-7zM43.200 28l-.6 8.500-2-7z" fill="#CBD5E1" />
      <path d="M23 16.500q9-5.500 18 0" fill="none" stroke="#fff" strokeWidth="1.200" strokeLinecap="round" opacity="0.8" />
    </>
  );
}

// Tabit: o arco de Órion. Rapaz de cabelo dourado e sorriso aberto, de colete e bandana de aventura.
function Tabit({ u }: ArtProps) {
  const id = `tab-${u}`;
  return (
    <>
      <Sky id={id} inner="#FDE68A" mid="#D97706" outer="#451A03" />
      <defs>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FCD34D" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
      </defs>
      <path d="M17.500 21C15 30 17 38 21 41l3-9-1-9z" fill={`url(#${id}-hair)`} />
      <path d="M16.500 21C16.500 9 24 5.500 32 5.500s15.500 3.500 15.500 15.500z" fill={`url(#${id}-hair)`} />
      <path d={SHOULDERS_M} fill="#92400E" />
      <path d="M26 48l6 9 6-9-6 3z" fill="#FEF3C7" />
      <path d="M10 54l10 10M54 54L44 64" stroke="#FCD34D" strokeWidth="1.600" strokeLinecap="round" />
      <circle cx="32" cy="60" r="1.200" fill="#FDE68A" />
      <Face id={id} male skin={["#FFEBD0", "#EDB88B"]} iris={["#78350F", "#FCD34D"]} ink="#3B1D08" line="#9A3412" mouth="open" brows="soft" blushOpacity={0} />
      {/* franja arrepiada */}
      <path d="M20.800 29C18.500 16 25 11 32 11s13.500 5 11.200 18l-3-5-2.500 4-3-6-2.500 5-3-5.500-3 6-2.500-4z" fill={`url(#${id}-hair)`} />
      <path d="M20.800 28l.6 8.500 2-7zM43.200 28l-.6 8.500-2-7z" fill="#B45309" />
      {/* bandana */}
      <path d="M19.500 20.500Q32 13 44.500 20.500l-.8 3.500Q32 17.500 20.300 24z" fill="#DC2626" />
      <path d="M44 22l5 3-5 1.500zM20 22l-5 3 5 1.500z" fill="#B91C1C" />
      <path d="M24 16q8-4 16 0" fill="none" stroke="#FEF3C7" strokeWidth="1.100" strokeLinecap="round" opacity="0.7" />
    </>
  );
}

export const ORION: readonly OrionInfo[] = [
  { id: "betelgeuse", gender: "masculino", name: "Betelgeuse", blurb: "O rapaz flamejante, ombro de Órion.", color: "#F97316", Art: styled(Betelgeuse, false) },
  { id: "rigel", gender: "feminino", name: "Rigel", blurb: "Supergigante azul-gelo, a mais brilhante de Órion.", color: "#38BDF8", Art: styled(Rigel, true) },
  { id: "bellatrix", gender: "feminino", name: "Bellatrix", blurb: "A guerreira, o outro ombro de Órion.", color: "#818CF8", Art: styled(Bellatrix, false) },
  { id: "alnilam", gender: "feminino", name: "Alnilam", blurb: "O fio de pérolas, no centro do Cinturão.", color: "#22D3EE", Art: styled(Alnilam, true) },
  { id: "alnitak", gender: "feminino", name: "Alnitak", blurb: "A mística do Cinturão, com suas estrelas companheiras.", color: "#A78BFA", Art: styled(Alnitak, false) },
  { id: "mintaka", gender: "feminino", name: "Mintaka", blurb: "A exploradora, na ponta do Cinturão.", color: "#2DD4BF", Art: styled(Mintaka, false) },
  { id: "saiph", gender: "feminino", name: "Saiph", blurb: "A travessa de brilho ultravioleta, no pé de Órion.", color: "#E879F9", Art: styled(Saiph, true) },
  { id: "meissa", gender: "masculino", name: "Meissa", blurb: "A cabeça de Órion: cabelo azul-petróleo bagunçado e gola ciano.", color: "#14B8A6", Art: styled(Meissa, true) },
  { id: "hatysa", gender: "masculino", name: "Hatysa", blurb: "A espada de Órion: cabelo prateado, olhar vermelho e calma.", color: "#94A3B8", Art: styled(Hatysa, true) },
  { id: "tabit", gender: "masculino", name: "Tabit", blurb: "O arco de Órion: cabelo dourado, sorriso aberto e espírito de aventura.", color: "#F59E0B", Art: styled(Tabit, true) },
  { id: "escura", gender: "masculino", name: "Estrela escura", blurb: "Rapaz de cabelo e jaqueta pretos, aro violeta e um buraco negro às costas.", color: "#8B5CF6", Art: styled(Escura, true) },
];

export function orionInfo(id: OrionId): OrionInfo {
  return ORION.find((o) => o.id === id) ?? ORION[0];
}
