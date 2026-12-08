import type { ComponentType } from "react";

// Os sete bonecos de Órion. Cada um é uma estrela da constelação, com as cores e a "personalidade" dela.
// São SVGs pequenos (64x64) desenhados à mão: não carregam imagem nenhuma e quase não pesam.

/** Mesma lista do servidor (server/src/profile/avatars.ts). */
export const ORION_IDS = ["betelgeuse", "rigel", "bellatrix", "alnilam", "alnitak", "mintaka", "saiph"] as const;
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
  /** Uma frase sobre a estrela, mostrada na escolha do avatar. */
  blurb: string;
  /** Cor marcante da estrela (realce da escolha). */
  color: string;
  Art: ComponentType<ArtProps>;
}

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

const INK = "#0B1221";

// ---------------------------------------------------------------------------------------------
// Betelgeuse: supergigante vermelha, o ombro flamejante. Pavio curto e coração quente.
function Betelgeuse({ u }: ArtProps) {
  return (
    <>
      <Sky id={`bet-${u}`} inner="#FDBA74" mid="#DC2626" outer="#3F0A0A" />
      <defs>
        <linearGradient id={`bet-flame-${u}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#EF4444" />
          <stop offset="1" stopColor="#FDE047" />
        </linearGradient>
        <radialGradient id={`bet-face-${u}`} cx="40%" cy="30%" r="75%">
          <stop offset="0" stopColor="#FFEDD5" />
          <stop offset="1" stopColor="#FB923C" />
        </radialGradient>
      </defs>
      {/* corpo */}
      <path d="M4 64c0-13 11-19 28-19s28 6 28 19z" fill="#B91C1C" />
      <path d="M22 47c3 5 7 7 10 7s7-2 10-7c-3-1-6-2-10-2s-7 1-10 2z" fill="#FDBA74" />
      {/* chamas */}
      <path d="M22 20c-5-5-2-10 1-14 0 4 3 6 5 9z" fill={`url(#bet-flame-${u})`} />
      <path d="M27 16c-3-7 2-12 5-17 3 5 8 10 5 17z" fill={`url(#bet-flame-${u})`} />
      <path d="M36 15c3-3 5-6 5-10 4 4 6 10 2 15z" fill={`url(#bet-flame-${u})`} />
      {/* cabeça */}
      <circle cx="32" cy="30" r="14.5" fill={`url(#bet-face-${u})`} />
      <circle cx="22.5" cy="34.5" r="2.6" fill="#EF4444" opacity="0.45" />
      <circle cx="41.5" cy="34.5" r="2.6" fill="#EF4444" opacity="0.45" />
      <ellipse cx="26.5" cy="30" rx="2.1" ry="2.8" fill={INK} />
      <ellipse cx="37.5" cy="30" rx="2.1" ry="2.8" fill={INK} />
      <circle cx="27.2" cy="29" r="0.8" fill="#fff" />
      <circle cx="38.2" cy="29" r="0.8" fill="#fff" />
      <path d="M22.5 24.5l7 2.6M41.5 24.5l-7 2.6" stroke="#7C2D12" strokeWidth="2" strokeLinecap="round" />
      <path d="M28 37.5q4 2.4 8 0" fill="none" stroke="#7C2D12" strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

// Rigel: supergigante azul-gelo, a mais brilhante de Órion. Calmo, frio e brilhante.
function Rigel({ u }: ArtProps) {
  return (
    <>
      <Sky id={`rig-${u}`} inner="#E0F2FE" mid="#0EA5E9" outer="#0A1E3F" />
      <defs>
        <radialGradient id={`rig-face-${u}`} cx="40%" cy="30%" r="75%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#BAE6FD" />
        </radialGradient>
      </defs>
      <path d="M4 64c0-13 11-19 28-19s28 6 28 19z" fill="#0284C7" />
      <path d="M22 47c3 5 7 7 10 7s7-2 10-7c-3-1-6-2-10-2s-7 1-10 2z" fill="#E0F2FE" />
      {/* coroa de gelo */}
      <g fill="#F0F9FF" stroke="#7DD3FC" strokeWidth="1" strokeLinejoin="round">
        <path d="M19 22l3-14 5 11z" />
        <path d="M27 18l5-17 5 17z" />
        <path d="M37 19l5-11 3 14z" />
      </g>
      <circle cx="32" cy="30" r="14.5" fill={`url(#rig-face-${u})`} />
      {/* franja de geada */}
      <path d="M18 29c1-9 8-12 14-12s13 3 14 12c-4-4-9-6-14-6s-10 2-14 6z" fill="#BAE6FD" />
      <ellipse cx="26.5" cy="32" rx="2" ry="2.5" fill="#0C4A6E" />
      <ellipse cx="37.5" cy="32" rx="2" ry="2.5" fill="#0C4A6E" />
      <circle cx="27.2" cy="31" r="0.8" fill="#fff" />
      <circle cx="38.2" cy="31" r="0.8" fill="#fff" />
      <Spark x={43.5} y={36} s={0.9} fill="#38BDF8" />
      <path d="M28 38q4 3.2 8 0" fill="none" stroke="#0C4A6E" strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

// Bellatrix: "a guerreira". Elmo alado, plumas de nebulosa e olhar decidido.
function Bellatrix({ u }: ArtProps) {
  return (
    <>
      <Sky id={`bel-${u}`} inner="#C7D2FE" mid="#4F46E5" outer="#1A1747" />
      <defs>
        <radialGradient id={`bel-face-${u}`} cx="40%" cy="30%" r="75%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#DDD6FE" />
        </radialGradient>
      </defs>
      {/* plumas e asas, atrás da cabeça */}
      <path d="M32 14c9-10 20-7 21 3-6-3-13-2-18 3z" fill="#E879F9" />
      <path d="M19 25c-7-1-11-5-12-10 6 0 10 2 13 6z" fill="#F5F3FF" />
      <path d="M45 25c7-1 11-5 12-10-6 0-10 2-13 6z" fill="#F5F3FF" />
      {/* corpo com ombreiras */}
      <path d="M4 64c0-13 11-19 28-19s28 6 28 19z" fill="#4338CA" />
      <circle cx="12" cy="52" r="6.5" fill="#C7D2FE" />
      <circle cx="52" cy="52" r="6.5" fill="#C7D2FE" />
      <path d="M22 47c3 5 7 7 10 7s7-2 10-7c-3-1-6-2-10-2s-7 1-10 2z" fill="#A5B4FC" />
      <circle cx="32" cy="31" r="13" fill={`url(#bel-face-${u})`} />
      {/* elmo */}
      <path d="M17.5 29c0-11 6-17 14.500-17s14.500 6 14.500 17c-3-3-8-5-14.500-5s-11.500 2-14.500 5z" fill="#E0E7FF" stroke="#818CF8" strokeWidth="1.2" strokeLinejoin="round" />
      <Spark x={32} y={19} s={0.8} fill="#E879F9" />
      <ellipse cx="26.5" cy="32" rx="2" ry="2.5" fill="#312E81" />
      <ellipse cx="37.5" cy="32" rx="2" ry="2.5" fill="#312E81" />
      <circle cx="27.2" cy="31" r="0.8" fill="#fff" />
      <circle cx="38.2" cy="31" r="0.8" fill="#fff" />
      <path d="M23 27.5l6-0.6M41 27.5l-6-0.6" stroke="#4338CA" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M28.5 38q3.5 2 7 0" fill="none" stroke="#4338CA" strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

// Alnilam: o "fio de pérolas", no centro do Cinturão. Sereno, de olhos fechados.
function Alnilam({ u }: ArtProps) {
  return (
    <>
      <Sky id={`aln-${u}`} inner="#CFFAFE" mid="#0891B2" outer="#06303F" />
      <defs>
        <radialGradient id={`aln-face-${u}`} cx="40%" cy="30%" r="75%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#CFFAFE" />
        </radialGradient>
      </defs>
      {/* cabelo comprido, atrás */}
      <path d="M16 31c0-12 6-18 16-18s16 6 16 18v15c-3-2-5-6-5-10H21c0 4-2 8-5 10z" fill="#0E7490" />
      <path d="M4 64c0-13 11-19 28-19s28 6 28 19z" fill="#06B6D4" />
      {/* colar de pérolas */}
      <g fill="#fff" stroke="#67E8F9" strokeWidth="0.8">
        <circle cx="21" cy="48.5" r="1.9" />
        <circle cx="26" cy="52" r="1.9" />
        <circle cx="32" cy="53.5" r="2.1" />
        <circle cx="38" cy="52" r="1.9" />
        <circle cx="43" cy="48.5" r="1.9" />
      </g>
      <circle cx="32" cy="31" r="13.5" fill={`url(#aln-face-${u})`} />
      {/* faixa com as três pérolas do Cinturão */}
      <path d="M18.500 24q13.500-7 27 0" fill="none" stroke="#22D3EE" strokeWidth="2.600" strokeLinecap="round" />
      <g fill="#fff" stroke="#22D3EE" strokeWidth="1">
        <circle cx="24" cy="22" r="2.2" />
        <circle cx="32" cy="20" r="2.5" />
        <circle cx="40" cy="22" r="2.2" />
      </g>
      <path d="M22.5 32q3.500 3.500 7 0M34.500 32q3.500 3.500 7 0" fill="none" stroke="#155E75" strokeWidth="1.900" strokeLinecap="round" />
      <circle cx="23" cy="37" r="2.400" fill="#5EEAD4" opacity="0.5" />
      <circle cx="41" cy="37" r="2.400" fill="#5EEAD4" opacity="0.5" />
      <path d="M28.500 38.500q3.500 2.800 7 0" fill="none" stroke="#155E75" strokeWidth="1.800" strokeLinecap="round" />
    </>
  );
}

// Alnitak: a "cinta" do Cinturão, uma estrela tripla. Mística, de capuz e olhos brilhantes.
function Alnitak({ u }: ArtProps) {
  return (
    <>
      <Sky id={`alk-${u}`} inner="#DDD6FE" mid="#7C3AED" outer="#170F3D" />
      {/* estrelas companheiras */}
      <circle cx="51" cy="13" r="2.600" fill="#F0ABFC" />
      <circle cx="56" cy="22" r="1.600" fill="#FDE68A" />
      {/* capa e capuz */}
      <path d="M5 64c0-15 7-21 12-26-3-7-3-14 0-20C20 11 26 7 32 7s12 4 15 11c3 6 3 13 0 20 5 5 12 11 12 26z" fill="#5B21B6" />
      <path d="M17 38c-2-7-2-13 1-19 3-6 8-9 14-9s11 3 14 9c3 6 3 12 1 19-3-3-8-5-15-5s-12 2-15 5z" fill="#7C3AED" />
      {/* rosto na sombra */}
      <ellipse cx="32" cy="31" rx="11" ry="12.500" fill="#1A1245" />
      <path d="M24 40c2 3 5 4.500 8 4.500s6-1.500 8-4.500c-2 1-5 1.500-8 1.500s-6-.5-8-1.500z" fill="#C4B5FD" />
      {/* olhos brilhantes */}
      <g fill="#F3E8FF">
        <ellipse cx="27" cy="30" rx="2.600" ry="3.200" />
        <ellipse cx="37" cy="30" rx="2.600" ry="3.200" />
      </g>
      <g fill="#E879F9">
        <circle cx="27.400" cy="30.500" r="1.200" />
        <circle cx="37.400" cy="30.500" r="1.200" />
      </g>
      <path d="M32 17l2.200 3.200L32 23.400 29.800 20.200z" fill="#F0ABFC" />
      <path d="M29.500 37.500q2.500 1.800 5 0" fill="none" stroke="#C4B5FD" strokeWidth="1.400" strokeLinecap="round" />
      {/* fecho da capa */}
      <Spark x={32} y={51} s={1.100} fill="#FDE68A" />
    </>
  );
}

// Mintaka: a ponta do Cinturão. Exploradora, de óculos de aviador e antena com estrela.
function Mintaka({ u }: ArtProps) {
  return (
    <>
      <Sky id={`min-${u}`} inner="#99F6E4" mid="#0D9488" outer="#04282A" />
      <defs>
        <radialGradient id={`min-face-${u}`} cx="40%" cy="30%" r="75%">
          <stop offset="0" stopColor="#F0FDFA" />
          <stop offset="1" stopColor="#99F6E4" />
        </radialGradient>
      </defs>
      {/* antena */}
      <path d="M32 13V5" stroke="#134E4A" strokeWidth="1.600" strokeLinecap="round" />
      <Spark x={32} y={4.500} s={1.100} fill="#FDE68A" />
      {/* jaqueta */}
      <path d="M4 64c0-13 11-19 28-19s28 6 28 19z" fill="#0F766E" />
      <path d="M32 46v18" stroke="#134E4A" strokeWidth="1.500" />
      <path d="M22 47c3 5 7 7 10 7s7-2 10-7c-3-1-6-2-10-2s-7 1-10 2z" fill="#5EEAD4" />
      <circle cx="32" cy="31" r="13.500" fill={`url(#min-face-${u})`} />
      {/* boné e óculos */}
      <path d="M17.500 27c0-10 6-15 14.500-15s14.500 5 14.500 15z" fill="#0D9488" />
      <path d="M17 26.500h30" stroke="#134E4A" strokeWidth="2.600" strokeLinecap="round" />
      <g stroke="#5EEAD4" strokeWidth="1.600" fill="#0F3D3E">
        <circle cx="26" cy="20.500" r="3.800" />
        <circle cx="38" cy="20.500" r="3.800" />
      </g>
      <circle cx="24.700" cy="19.200" r="1.100" fill="#CCFBF1" />
      <circle cx="36.700" cy="19.200" r="1.100" fill="#CCFBF1" />
      <ellipse cx="27" cy="33.500" rx="1.800" ry="2.300" fill="#134E4A" />
      <ellipse cx="37" cy="33.500" rx="1.800" ry="2.300" fill="#134E4A" />
      <path d="M27.500 38.500q4.500 4.500 9 0z" fill="#134E4A" />
    </>
  );
}

// Saiph: o pé de Órion, de brilho ultravioleta. Travesso, de cabelo espetado e sorriso de lado.
function Saiph({ u }: ArtProps) {
  return (
    <>
      <Sky id={`sai-${u}`} inner="#F5D0FE" mid="#A21CAF" outer="#2E0A45" />
      <defs>
        <radialGradient id={`sai-face-${u}`} cx="40%" cy="30%" r="75%">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#F3D9FF" />
        </radialGradient>
        <linearGradient id={`sai-hair-${u}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#581C87" />
          <stop offset="1" stopColor="#E879F9" />
        </linearGradient>
      </defs>
      {/* cabelo espetado, atrás */}
      <path d="M17 27L12 11l9 7 2-14 8 12 7-13 3 14 9-8-4 17z" fill={`url(#sai-hair-${u})`} />
      <path d="M4 64c0-13 11-19 28-19s28 6 28 19z" fill="#7E22CE" />
      {/* cachecol */}
      <path d="M16 48q16 9 32 0v6q-16 9-32 0z" fill="#F0ABFC" />
      <path d="M24 51.500v6M32 53v6M40 51.500v6" stroke="#A21CAF" strokeWidth="1.800" strokeLinecap="round" />
      <circle cx="32" cy="31" r="13.500" fill={`url(#sai-face-${u})`} />
      <path d="M18.500 27c2-6 7-9 13.500-9s11.500 3 13.500 9c-4-3-8.500-4.500-13.500-4.500S22.500 24 18.500 27z" fill="#C026D3" />
      <ellipse cx="26.500" cy="32.500" rx="2" ry="2.700" fill="#3B0764" />
      <ellipse cx="37.500" cy="32.500" rx="2" ry="2.700" fill="#3B0764" />
      <circle cx="27.200" cy="31.500" r="0.8" fill="#fff" />
      <circle cx="38.200" cy="31.500" r="0.8" fill="#fff" />
      <path d="M22.500 28.500l7-.8M34 26l8 2.600" stroke="#701A75" strokeWidth="1.800" strokeLinecap="round" />
      <path d="M26 38.500q7.500 6.500 13-1z" fill="#3B0764" />
      <path d="M31 40.200l1.600-2.200 1.800 2.400z" fill="#fff" />
      <Spark x={46} y={18} s={0.8} fill="#FDE68A" />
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
];

export function orionInfo(id: OrionId): OrionInfo {
  return ORION.find((o) => o.id === id) ?? ORION[0];
}
