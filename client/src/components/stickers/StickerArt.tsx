import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { heroInfo, isHeroId } from "../../lib/avatars/heroes";
import { isOrionId, orionInfo } from "../../lib/avatars/orion";
import { ACTIONS, avatarColor, parseStickerId, STICKER_AVATARS, stickerTitle, type StickerAction, type StickerAvatarId } from "../../lib/stickers/catalog";

// A arte das figurinhas, em SVG (128 x 128), sem imagem nenhuma além dos retratos dos avatares. Uma figurinha é o retrato de
// um avatar num "adesivo" de borda branca, com um adereço que mostra a cena (acenando, tomando café, num foguete...) e uma
// faixa com o texto. As raras têm moldura holográfica, uma cena própria da conquista e a faixa com o nome dela.
// Tudo é estático (nada se mexe) e usa só formas simples, para o chat com muitas figurinhas continuar leve.
// As cores aqui são do DESENHO (como nos bonecos), não da interface: não mudam com o tema.

const OUT = "#1E1B2E"; // contorno
const SKIN = "#FFD9B8";
const FONT = "system-ui, 'Segoe UI', Roboto, sans-serif";

type Anim = "wave" | "bob" | "hop" | "breathe" | "sway" | "pop" | "floatup" | "twinkle" | "fall" | "drip" | "shake" | "laugh" | "flame" | "blink" | "pulse" | "sip" | "spin" | "grow" | "flag" | "burst" | "wiggle";

interface KProps {
  /** O movimento (os @keyframes estão em styles/index.css, "Figurinhas animadas"). */
  a: Anim;
  /** Atraso em segundos (para as peças não se mexerem todas juntas). */
  d?: number;
  /** Duração em segundos (muda a velocidade padrão do movimento). */
  t?: number;
  /** Centro do giro/escala, em unidades do desenho ("101px 100px"). Sem isto, use `c`, `b` ou `top`. */
  o?: string;
  /** Em torno do centro da própria peça / da base / do topo. */
  c?: boolean;
  b?: boolean;
  top?: boolean;
  children: ReactNode;
}

/** Uma peça que se mexe em loop. Parada quando a figurinha está fora da tela, no modo desempenho ou com "menos movimento". */
function K({ a, d, t, o, c, b, top, children }: KProps) {
  const style: CSSProperties & Record<string, string> = {};
  if (d) style["--d"] = `${d}s`;
  if (t) style["--t"] = `${t}s`;
  if (o) style.transformOrigin = o;
  return (
    <g className={`stk-k stk-${a}${c ? " stk-kc" : b ? " stk-kb" : top ? " stk-kt" : ""}`} style={style}>
      {children}
    </g>
  );
}

interface PropProps {
  /** Espelha o adereço para o outro lado (alterna entre os avatares, para a fileira não ficar repetida). */
  flip: boolean;
}

/** Posiciona um adereço no canto de baixo (e o espelha quando `flip`). */
function Side({ flip, children }: PropProps & { children: ReactNode }) {
  return <g transform={flip ? "translate(128 0) scale(-1 1)" : undefined}>{children}</g>;
}

const stroke = { stroke: OUT, strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

function Heart({ x, y, s = 1, rot = 0 }: { x: number; y: number; s?: number; rot?: number }) {
  return <path transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} d="M0 5C-11-3-7-12 0-6C7-12 11-3 0 5Z" fill="#F43F5E" stroke="#9F1239" strokeWidth="1.3" strokeLinejoin="round" />;
}

function Sparkle({ x, y, s = 1, fill = "#FEF08A" }: { x: number; y: number; s?: number; fill?: string }) {
  return <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-5C.4-1.4 1.4-.4 5 0 1.4.4.4 1.4 0 5-.4 1.4-1.4.4-5 0-1.4-.4-.4-1.4 0-5Z" fill={fill} />;
}

// ---- Adereços das figurinhas livres (um por ação) ----------------------------------------------------

function Props({ action, flip }: { action: StickerAction; flip: boolean }) {
  switch (action) {
    case "oi":
      return (
        <Side flip={flip}>
          <K a="pulse" t={1.2} o="84px 66px">
            <path d="M83 58q-7 7-5 17M78 52q-8 3-10 11" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
          </K>
          <K a="wave" o="101px 102px">
            <g transform="translate(101 84) rotate(16)">
              {[-12, -4, 4, 12].map((x) => (
                <rect key={x} x={x - 3.4} y={-23 + Math.abs(x) * 0.4} width="6.8" height="17" rx="3.4" fill={SKIN} {...stroke} />
              ))}
              <rect x="-24" y="-8" width="9" height="16" rx="4.5" transform="rotate(-38 -19 0)" fill={SKIN} {...stroke} />
              <rect x="-15" y="-9" width="30" height="24" rx="11" fill={SKIN} {...stroke} />
            </g>
          </K>
        </Side>
      );
    case "joinha":
      return (
        <Side flip={flip}>
          <K a="pop" o="100px 96px">
            <g transform="translate(100 88) rotate(-8)">
              <rect x="-9" y="-30" width="10" height="22" rx="5" fill={SKIN} {...stroke} />
              <rect x="-16" y="-10" width="32" height="26" rx="10" fill={SKIN} {...stroke} />
              <path d="M-16 -1h32M-16 6h32" stroke={OUT} strokeWidth="1.2" opacity="0.5" fill="none" />
              <rect x="-14" y="14" width="28" height="9" rx="3" fill="#38BDF8" {...stroke} />
            </g>
          </K>
          <K a="twinkle" c>
            <Sparkle x={118} y={52} s={1.1} />
          </K>
          <K a="twinkle" c d={0.6}>
            <Sparkle x={84} y={50} s={0.7} />
          </K>
        </Side>
      );
    case "haha":
      return (
        <>
          {[[22, 74, 1, 0], [106, 74, 1, 0.4], [14, 88, 0.7, 0.8], [114, 88, 0.7, 1.1]].map(([x, y, s, d]) => (
            <K key={`${x}-${y}`} a="drip" d={d}>
              <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-8C5-1 6 4 0 7-6 4-5-1 0-8Z" fill="#7DD3FC" stroke="#0369A1" strokeWidth="1.4" strokeLinejoin="round" />
            </K>
          ))}
          <K a="pop" t={0.5} o="104px 22px">
            <g transform="rotate(12 104 24)" fontFamily={FONT} fontWeight="900" fontSize="15" textAnchor="middle" fill="#FDE047" stroke={OUT} strokeWidth="3" paintOrder="stroke">
              <text x="104" y="26">HA!</text>
            </g>
          </K>
          <K a="pop" t={0.5} d={0.25} o="22px 22px">
            <g transform="rotate(-14 22 22)" fontFamily={FONT} fontWeight="900" fontSize="11" textAnchor="middle" fill="#FDE047" stroke={OUT} strokeWidth="2.6" paintOrder="stroke">
              <text x="22" y="24">HA</text>
            </g>
          </K>
        </>
      );
    case "amei":
      return (
        <>
          <K a="floatup" t={2.6}><Heart x={104} y={34} s={1.5} rot={12} /></K>
          <K a="floatup" t={2.6} d={0.7}><Heart x={26} y={40} s={1.05} rot={-14} /></K>
          <K a="floatup" t={2.6} d={1.4}><Heart x={114} y={64} s={0.8} rot={8} /></K>
          <K a="floatup" t={2.6} d={2}><Heart x={14} y={70} s={0.65} rot={-8} /></K>
          <K a="twinkle" c d={0.3}><Sparkle x={88} y={16} s={0.9} /></K>
        </>
      );
    case "gg":
      return (
        <Side flip={flip}>
          <K a="bob" t={1.2}>
            <K a="wiggle" t={2.4} o="100px 100px">
              <g transform="translate(100 82)">
                <path d="M-9-16h18v9c0 8-4 12-9 12s-9-4-9-12Z" fill="#FBBF24" {...stroke} />
                <path d="M-9-12h-6q-1 8 6 10M9-12h6q1 8-6 10" fill="none" stroke="#B45309" strokeWidth="2.2" strokeLinecap="round" />
                <rect x="-2.5" y="5" width="5" height="7" fill="#F59E0B" {...stroke} />
                <rect x="-8" y="12" width="16" height="6" rx="2" fill="#92400E" {...stroke} />
                <path d="M-4-12q0 6 2 8" stroke="#FEF3C7" strokeWidth="2" fill="none" strokeLinecap="round" />
              </g>
            </K>
          </K>
          <K a="twinkle" c><Sparkle x={118} y={60} s={1.2} /></K>
          <K a="twinkle" c d={0.8}><Sparkle x={82} y={60} s={0.8} fill="#fff" /></K>
        </Side>
      );
    case "zzz":
      return (
        <>
          <g fontFamily={FONT} fontWeight="900" textAnchor="middle" fill="#E0F2FE" stroke="#1E3A8A" strokeWidth="3" paintOrder="stroke">
            <K a="floatup" t={3}><text x="92" y="40" fontSize="17">Z</text></K>
            <K a="floatup" t={3} d={1}><text x="105" y="28" fontSize="13">z</text></K>
            <K a="floatup" t={3} d={2}><text x="115" y="17" fontSize="10">z</text></K>
          </g>
          <K a="breathe" t={4} o="30px 20px"><path d="M26 14a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z" fill="#FDE68A" {...stroke} /></K>
          <K a="twinkle" c><Sparkle x={44} y={14} s={0.7} fill="#fff" /></K>
        </>
      );
    case "cafe":
      return (
        <Side flip={flip}>
          <K a="sip" o="100px 100px">
            <g transform="translate(100 86)">
              <K a="floatup" t={2} o="0px 0px"><path d="M-4-14q-4-5 0-9t0-8" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity="0.95" /></K>
              <K a="floatup" t={2} d={0.9}><path d="M4-14q-4-5 0-9t0-8" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity="0.95" /></K>
              <path d="M10-4h5a6 6 0 0 1 0 12h-5" fill="none" stroke={OUT} strokeWidth="5" strokeLinecap="round" />
              <path d="M10-4h5a6 6 0 0 1 0 12h-5" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M-11-9h22v14c0 6-5 10-11 10s-11-4-11-10Z" fill="#fff" {...stroke} />
              <ellipse cx="0" cy="-9" rx="11" ry="3" fill="#78350F" {...stroke} />
              <path d="M-6 0q0 7 3 10" stroke="#CBD5E1" strokeWidth="2" fill="none" strokeLinecap="round" />
            </g>
          </K>
        </Side>
      );
    case "pipoca":
      return (
        <Side flip={flip}>
          <g transform="translate(100 86)">
            {[[-9, -10, 0], [0, -14, 0.3], [9, -10, 0.6], [-4, -7, 0.15], [5, -6, 0.45]].map(([x, y, d]) => (
              <K key={`${x}${y}`} a="hop" d={d} t={1.1}>
                <circle cx={x} cy={y} r="5.4" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.3" />
              </K>
            ))}
            <path d="M-12-4h24l-3.500 24h-17Z" fill="#fff" {...stroke} />
            <path d="M-6-4l-1.500 24M0-4v24M6-4l1.500 24" stroke="#EF4444" strokeWidth="4.500" />
            <path d="M-12-4h24l-3.500 24h-17Z" fill="none" {...stroke} />
          </g>
        </Side>
      );
    case "festa":
      return (
        <>
          <K a="wiggle" t={1.4} o="62px 38px">
            <g transform="translate(60 22) rotate(-12)">
              <path d="M-15 16 0-22 15 16Z" fill="#A855F7" {...stroke} />
              <path d="M-9 4 8 4M-12 11h24" stroke="#FDE047" strokeWidth="3" strokeLinecap="round" />
              <circle cx="0" cy="-23" r="4.500" fill="#FDE047" {...stroke} />
              <rect x="-17" y="14" width="34" height="6" rx="3" fill="#EC4899" {...stroke} />
            </g>
          </K>
          {[[18, 22, "#F43F5E", 0], [108, 30, "#38BDF8", 0.5], [26, 60, "#FDE047", 1], [104, 56, "#34D399", 1.5], [14, 40, "#A855F7", 0.25], [116, 44, "#F97316", 0.75], [40, 14, "#38BDF8", 1.2], [90, 12, "#FDE047", 1.8]].map(([x, y, c, d]) => (
            <K key={`${x}${y}`} a="fall" d={Number(d)} t={2.6}>
              <rect x={Number(x)} y={Number(y)} width="5" height="9" rx="1.500" fill={String(c)} transform={`rotate(${Number(x) * 3} ${Number(x)} ${Number(y)})`} />
            </K>
          ))}
          <K a="wiggle" t={1.6} o="96px 12px"><path d="M96 12q8 10 0 20" fill="none" stroke="#F43F5E" strokeWidth="2.200" strokeLinecap="round" /></K>
          <K a="wiggle" t={1.8} o="24px 90px"><path d="M24 90q-8 8-2 18" fill="none" stroke="#F43F5E" strokeWidth="2.200" strokeLinecap="round" /></K>
        </>
      );
    case "mic":
      return (
        <Side flip={flip}>
          <K a="pulse" t={1.3} o="86px 72px"><path d="M82 66q-6 6 0 14" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" /></K>
          <K a="pulse" t={1.3} d={0.45} o="86px 72px"><path d="M76 62q-9 10 0 22" fill="none" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" /></K>
          <K a="wiggle" t={1.1} o="100px 100px">
            <g transform="translate(100 82) rotate(-24)">
              <rect x="-3.500" y="4" width="7" height="22" rx="3.500" fill="#334155" {...stroke} />
              <rect x="-5.500" y="0" width="11" height="6" rx="2" fill="#94A3B8" {...stroke} />
              <circle cx="0" cy="-8" r="10" fill="#CBD5E1" {...stroke} />
              <path d="M-9-8h18M-7-13h14M-7-3h14M0-18v20" stroke="#64748B" strokeWidth="1.200" fill="none" />
            </g>
          </K>
        </Side>
      );
    case "game":
      return (
        <Side flip={flip}>
          <K a="wiggle" t={0.5} o="92px 98px">
            <g transform="translate(92 92)">
              <path d="M-20-6a10 10 0 0 1 10-8h20a10 10 0 0 1 10 8l5 12a7 7 0 0 1-12 5l-4-5h-18l-4 5a7 7 0 0 1-12-5Z" fill="#475569" {...stroke} />
              <path d="M-13-3v8M-17 1h8" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" />
              <K a="blink" t={0.6}><circle cx="12" cy="-3" r="2.700" fill="#F43F5E" stroke={OUT} strokeWidth="1" /></K>
              <K a="blink" t={0.6} d={0.2}><circle cx="18" cy="2" r="2.700" fill="#34D399" stroke={OUT} strokeWidth="1" /></K>
              <K a="blink" t={0.6} d={0.4}><circle cx="6" cy="2" r="2.700" fill="#FACC15" stroke={OUT} strokeWidth="1" /></K>
            </g>
          </K>
          <K a="twinkle" c><Sparkle x={112} y={66} s={0.9} fill="#fff" /></K>
        </Side>
      );
    case "foguete":
      return (
        <Side flip={flip}>
          <K a="pulse" t={0.9} o="86px 92px"><path d="M70 96q4-8 12-10M62 88q6-8 14-8" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity="0.7" /></K>
          <K a="shake">
            <g transform="translate(102 70) rotate(40)">
              <K a="flame" o="0px 12px">
                <path d="M-4 12Q0 30 4 12Z" fill="#FB923C" stroke="#C2410C" strokeWidth="1.200" />
                <path d="M-2 12Q0 22 2 12Z" fill="#FDE047" />
              </K>
              <path d="M-6 3-14 15-6 12ZM6 3 14 15 6 12Z" fill="#EF4444" {...stroke} />
              <path d="M0-21C9-13 10 5 6 12h-12C-10 5-9-13 0-21Z" fill="#fff" {...stroke} />
              <path d="M0-21C4-18 6-15 6.500-11h-13C-6-15-4-18 0-21Z" fill="#EF4444" {...stroke} />
              <circle cx="0" cy="-4" r="4.200" fill="#38BDF8" {...stroke} />
            </g>
          </K>
          <K a="twinkle" c><Sparkle x={118} y={40} s={1} /></K>
          <K a="twinkle" c d={0.7}><Sparkle x={84} y={96} s={0.7} fill="#fff" /></K>
        </Side>
      );
  }
}

// ---- Cenas das figurinhas raras -----------------------------------------------------------------------

function RareScene({ id }: { id: string }) {
  switch (id) {
    case "r:voz-1h":
      return (
        <>
          <path d="M28 58a36 36 0 0 1 72 0" fill="none" stroke="#E2E8F0" strokeWidth="5" strokeLinecap="round" />
          <rect x="22" y="52" width="10" height="20" rx="5" fill="#38BDF8" {...stroke} />
          <rect x="96" y="52" width="10" height="20" rx="5" fill="#38BDF8" {...stroke} />
          <path d="M30 72q2 16 24 17" fill="none" stroke="#E2E8F0" strokeWidth="2.600" strokeLinecap="round" />
          <K a="blink" t={1}><circle cx="56" cy="89" r="3.600" fill="#F43F5E" {...stroke} /></K>
          <K a="pop" t={1.8} o="98px 30px">
            <path d="M84 8h28a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H98l-8 7 1-7h-7a6 6 0 0 1-6-6v-8a6 6 0 0 1 6-6Z" fill="#fff" {...stroke} />
            <text x="98" y="23" fontFamily={FONT} fontWeight="800" fontSize="10" textAnchor="middle" fill={OUT}>Alô?</text>
          </K>
        </>
      );
    case "r:voz-10h":
      return (
        <>
          <path d="M16 38 28 22 44 28 36 46ZM96 24 110 32 104 50" fill="none" stroke="#7DD3FC" strokeWidth="1.400" strokeDasharray="3 2" />
          {[[16, 38], [28, 22], [44, 28], [36, 46], [96, 24], [110, 32], [104, 50]].map(([x, y], i) => (
            <K key={`${x}${y}`} a="twinkle" c d={i * 0.23}>
              <Sparkle x={x} y={y} s={0.9} />
            </K>
          ))}
          <rect x="28" y="82" width="72" height="17" rx="5" fill="#0369A1" {...stroke} />
          {[36, 48, 60, 72, 84].map((x, i) => (
            <K key={x} a="blink" t={1.5} d={i * 0.3}>
              <rect x={x} y="86" width="7" height="9" rx="2" fill={["#34D399", "#FDE047", "#38BDF8", "#F43F5E", "#34D399"][i]} />
            </K>
          ))}
        </>
      );
    case "r:voz-50h":
      return (
        <>
          <path d="M98 102 108 50 118 102M101 88h14M103 74h10" fill="none" stroke="#E2E8F0" strokeWidth="2.600" strokeLinecap="round" />
          <K a="blink" t={0.9}><circle cx="108" cy="48" r="3.400" fill="#F43F5E" {...stroke} /></K>
          <K a="pulse" t={1.4} o="108px 48px"><path d="M98 40a14 14 0 0 1 0 16M118 40a14 14 0 0 0 0 16" fill="none" stroke="#FDE047" strokeWidth="2.200" strokeLinecap="round" /></K>
          <K a="pulse" t={1.4} d={0.5} o="108px 48px"><path d="M92 36a22 22 0 0 1 0 24M124 36a22 22 0 0 0 0 24" fill="none" stroke="#FDE047" strokeWidth="2.200" strokeLinecap="round" /></K>
          {[0, 1, 2, 3].map((i) => (
            <K key={i} a="grow" b d={i * 0.18} t={0.9 + i * 0.12}>
              <rect x={14 + i * 8} y={96 - [8, 14, 10, 18][i]} width="5" height={[8, 14, 10, 18][i]} rx="2" fill="#38BDF8" {...stroke} strokeWidth={1} />
            </K>
          ))}
        </>
      );
    case "r:live-10min":
      return (
        <>
          <path d="M72 62V56M100 62V56M68 56h38" stroke="#E2E8F0" strokeWidth="2.200" strokeLinecap="round" />
          <rect x="58" y="62" width="56" height="24" rx="7" fill="#DC2626" stroke="#fff" strokeWidth="2.400" />
          <K a="blink" t={1}><circle cx="68" cy="74" r="3.600" fill="#FDE047" /></K>
          <text x="93" y="79" fontFamily={FONT} fontWeight="900" fontSize="11.500" textAnchor="middle" fill="#fff">NO AR</text>
          <K a="bob" t={1}><path d="M14 42l8-8 4 7 6-10" fill="none" stroke="#FDE047" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" /></K>
        </>
      );
    case "r:live-5h":
      return (
        <>
          <K a="wiggle" t={3} o="102px 90px">
            <g transform="translate(102 82) rotate(-28)">
              <path d="M-14-8a16 16 0 0 0 28 0Z" fill="#E2E8F0" {...stroke} />
              <path d="M0-3v16M-8 15h16" stroke="#E2E8F0" strokeWidth="3" strokeLinecap="round" />
              <circle cx="0" cy="-12" r="2.600" fill="#F43F5E" {...stroke} strokeWidth={1} />
            </g>
          </K>
          <K a="blink" t={1.4}><path d="M82 54a16 16 0 0 1 14-10" fill="none" stroke="#34D399" strokeWidth="2.600" strokeLinecap="round" /></K>
          <K a="blink" t={1.4} d={0.45}><path d="M76 46a24 24 0 0 1 20-16" fill="none" stroke="#34D399" strokeWidth="2.600" strokeLinecap="round" /></K>
          {[0, 1, 2, 3].map((i) => (
            <K key={i} a="grow" b d={i * 0.2} t={1.2}>
              <rect x={14 + i * 8} y={98 - (8 + i * 7)} width="5.500" height={8 + i * 7} rx="2" fill="#34D399" {...stroke} strokeWidth={1} />
            </K>
          ))}
        </>
      );
    case "r:watch-5h":
      return (
        <>
          <g transform="translate(98 84) scale(1.25)">
            {[[-9, -10, 0], [0, -14, 0.3], [9, -10, 0.6], [-4, -7, 0.15], [5, -6, 0.45]].map(([x, y, d]) => (
              <K key={`${x}${y}`} a="hop" d={d} t={1.1}>
                <circle cx={x} cy={y} r="5.400" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.200" />
              </K>
            ))}
            <path d="M-12-4h24l-3.500 24h-17Z" fill="#fff" {...stroke} strokeWidth={1.300} />
            <path d="M-6-4l-1.500 24M0-4v24M6-4l1.500 24" stroke="#EF4444" strokeWidth="4.500" />
            <path d="M-12-4h24l-3.500 24h-17Z" fill="none" {...stroke} strokeWidth={1.300} />
          </g>
          <K a="wiggle" t={2} o="28px 88px">
          <g transform="rotate(-12 28 88)">
            <rect x="12" y="78" width="34" height="18" rx="3" fill="#FBBF24" {...stroke} />
            <circle cx="12" cy="87" r="3" fill="#0F172A" />
            <circle cx="46" cy="87" r="3" fill="#0F172A" />
            <text x="29" y="91" fontFamily={FONT} fontWeight="900" fontSize="9" textAnchor="middle" fill={OUT}>VIP</text>
          </g>
          </K>
        </>
      );
    case "r:chat-100":
      return (
        <>
          <K a="bob" t={1.8}>
            <path d="M8 66h34a6 6 0 0 1 6 6v10a6 6 0 0 1-6 6H26l-8 8 1-8H8a6 6 0 0 1-6-6V72a6 6 0 0 1 6-6Z" fill="#fff" {...stroke} />
          </K>
          <K a="blink" t={0.9}><circle cx="16" cy="77" r="2.200" fill={OUT} /></K>
          <K a="blink" t={0.9} d={0.3}><circle cx="25" cy="77" r="2.200" fill={OUT} /></K>
          <K a="blink" t={0.9} d={0.6}><circle cx="34" cy="77" r="2.200" fill={OUT} /></K>
          <K a="bob" t={1.8} d={0.6}>
            <path d="M92 74h26a5 5 0 0 1 5 5v7a5 5 0 0 1-5 5h-8l-6 6 1-6h-13a5 5 0 0 1-5-5v-7a5 5 0 0 1 5-5Z" fill="#C4B5FD" {...stroke} />
          </K>
          <K a="pop" c t={0.9}><Heart x={104} y={83} s={0.8} /></K>
          <K a="pop" t={1.4} d={0.3} o="101px 20px">
            <path d="M88 10h26a6 6 0 0 1 6 6v7a6 6 0 0 1-6 6h-8l-5 6 1-6H88a6 6 0 0 1-6-6v-7a6 6 0 0 1 6-6Z" fill="#FDE047" {...stroke} />
            <text x="101" y="25" fontFamily={FONT} fontWeight="900" fontSize="13" textAnchor="middle" fill={OUT}>!!</text>
          </K>
        </>
      );
    case "r:chat-1000":
      return (
        <>
          <rect x="10" y="78" width="44" height="22" rx="3" fill="#FEF3C7" {...stroke} />
          <ellipse cx="10" cy="89" rx="3.500" ry="11" fill="#FCD34D" {...stroke} />
          <ellipse cx="54" cy="89" rx="3.500" ry="11" fill="#FCD34D" {...stroke} />
          <path d="M18 85h28M18 90h22M18 95h26" stroke="#92400E" strokeWidth="1.600" strokeLinecap="round" />
          <K a="wiggle" t={1.2} o="94px 104px">
            <path d="M96 100Q98 70 120 56Q116 82 98 100Z" fill="#E2E8F0" {...stroke} />
            <path d="M98 100q8-26 22-44" fill="none" stroke="#94A3B8" strokeWidth="1.200" />
            <path d="M94 104l4-5" stroke={OUT} strokeWidth="3" strokeLinecap="round" />
          </K>
          <K a="twinkle" c><circle cx="90" cy="106" r="2" fill="#38BDF8" /></K>
        </>
      );
    case "r:dias-7":
      return (
        <>
          <rect x="82" y="60" width="40" height="40" rx="5" fill="#fff" {...stroke} />
          <path d="M82 65a5 5 0 0 1 5-5h30a5 5 0 0 1 5 5v7H82Z" fill="#EF4444" {...stroke} />
          <path d="M92 56v8M112 56v8" stroke={OUT} strokeWidth="3" strokeLinecap="round" />
          <text x="102" y="94" fontFamily={FONT} fontWeight="900" fontSize="22" textAnchor="middle" fill={OUT}>7</text>
          <K a="pop" c t={1.4}><path d="M14 78l5 5 10-12" fill="none" stroke="#34D399" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></K>
          <K a="twinkle" c><Sparkle x={20} y={30} s={1.1} /></K>
        </>
      );
    case "r:dias-30":
      return (
        <>
          <rect x="82" y="62" width="40" height="38" rx="5" fill="#fff" {...stroke} />
          <path d="M82 67a5 5 0 0 1 5-5h30a5 5 0 0 1 5 5v7H82Z" fill="#F97316" {...stroke} />
          <text x="102" y="95" fontFamily={FONT} fontWeight="900" fontSize="19" textAnchor="middle" fill={OUT}>30</text>
          <K a="flame" t={0.7} o="102px 56px">
            <path d="M102 24c6 8 12 12 10 22a10 10 0 0 1-20 0c0-5 3-7 4-12 3 3 3 5 5 6 1-6-1-10 1-16Z" fill="#F97316" {...stroke} />
            <K a="flame" t={0.5} d={0.15} o="102px 54px"><path d="M102 38c3 4 5 6 4 10a4.500 4.500 0 0 1-9 0c0-3 3-4 5-10Z" fill="#FDE047" /></K>
          </K>
        </>
      );
    case "r:pioneiro-2026":
      return (
        <>
          <circle cx="64" cy="132" r="40" fill="#7C3AED" {...stroke} />
          <circle cx="44" cy="108" r="5" fill="#6D28D9" />
          <circle cx="78" cy="112" r="3.500" fill="#6D28D9" />
          <path d="M92 98V54" stroke="#E2E8F0" strokeWidth="2.600" strokeLinecap="round" />
          <K a="flag" t={1.3} o="92px 64px">
            <path d="M92 56h26l-5 8 5 8H92Z" fill="#EF4444" {...stroke} />
            <text x="104" y="67" fontFamily={FONT} fontWeight="900" fontSize="7" textAnchor="middle" fill="#fff">2026</text>
          </K>
          <K a="twinkle" c><Sparkle x={20} y={34} s={1.1} /></K>
          <K a="twinkle" c d={0.7}><Sparkle x={112} y={20} s={0.8} fill="#fff" /></K>
        </>
      );
    case "r:reveillon-2026":
      return (
        <>
          {[[24, 30, 12, 0], [102, 22, 9, 1.1]].map(([cx, cy, r, bd]) => (
            <K key={cx} a="burst" t={2.2} d={bd} o={`${cx}px ${cy}px`}>
              {Array.from({ length: 8 }, (_, i) => {
                const a = (i * Math.PI) / 4;
                return <path key={i} d={`M${cx + Math.cos(a) * r * 0.5} ${cy + Math.sin(a) * r * 0.5}L${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}`} stroke={["#FDE047", "#F43F5E", "#38BDF8", "#34D399"][i % 4]} strokeWidth="2.600" strokeLinecap="round" />;
              })}
              <circle cx={cx} cy={cy} r="2.200" fill="#fff" />
            </K>
          ))}
          <g transform="translate(104 86) rotate(14)">
            <path d="M-6-4h12v26h-12Z" fill="#15803D" {...stroke} />
            <path d="M-3-16h6v12h-6Z" fill="#15803D" {...stroke} />
            <rect x="-4" y="-19" width="8" height="4" rx="1" fill="#FDE047" {...stroke} strokeWidth={1.200} />
            <rect x="-6" y="6" width="12" height="8" fill="#FEF3C7" />
          </g>
          <K a="bob" t={1.6}><path d="M16 88h14l-2 10q-5 4-10 0Z" fill="#FDE68A" {...stroke} /></K>
          <K a="twinkle" c><Sparkle x={14} y={64} s={0.9} /></K>
        </>
      );
    case "r:constelacao-completa":
      return (
        <>
          <K a="bob" t={2}>
            <path d="M40 22 46 8 54 18 64 4 74 18 82 8 88 22Z" fill="#FBBF24" {...stroke} />
            <rect x="40" y="20" width="48" height="6" rx="3" fill="#F59E0B" {...stroke} />
            {[48, 64, 80].map((x) => <circle key={x} cx={x} cy="23" r="2.200" fill="#F43F5E" />)}
          </K>
          {Array.from({ length: 7 }, (_, i) => {
            const a = Math.PI * (0.1 + (i * 0.8) / 6);
            return (
              <K key={i} a="twinkle" c d={i * 0.22}>
                <Sparkle x={64 + Math.cos(a + Math.PI) * 54} y={58 - Math.sin(a + Math.PI) * 54 + 6} s={1.1} fill={["#FDE047", "#38BDF8", "#F472B6", "#34D399", "#FB923C", "#A78BFA", "#fff"][i]} />
              </K>
            );
          })}
        </>
      );
    default:
      return null;
  }
}

// ---- Montagem ------------------------------------------------------------------------------------------

/** O retrato do avatar, recortado em círculo (centro e raio no sistema 128 x 128). */
function Portrait({ avatar, cx, cy, r, uid }: { avatar: StickerAvatarId; cx: number; cy: number; r: number; uid: string }) {
  if (isHeroId(avatar)) {
    return <image href={heroInfo(avatar).image} x={cx - r} y={cy - r} width={r * 2} height={r * 2} preserveAspectRatio="xMidYMid slice" />;
  }
  if (isOrionId(avatar)) {
    const { Art } = orionInfo(avatar);
    return (
      <svg x={cx - r} y={cy - r} width={r * 2} height={r * 2} viewBox="0 0 64 64">
        <Art u={uid} />
      </svg>
    );
  }
  return null;
}

/** Cada avatar inclina um pouco para um lado: a fileira de figurinhas de uma mesma ação não fica idêntica. */
/** O que o retrato faz em cada ação (além dos adereços): respira, balança, ri, treme. */
const PORTRAIT_ANIM: Record<StickerAction, { a: Anim; t?: number }> = {
  oi: { a: "bob", t: 1.4 }, joinha: { a: "breathe", t: 1.2 }, haha: { a: "laugh" }, amei: { a: "breathe", t: 1.5 },
  gg: { a: "bob", t: 1.2 }, zzz: { a: "sway", t: 3.6 }, cafe: { a: "bob", t: 2.8 }, pipoca: { a: "laugh", t: 0.9 },
  festa: { a: "wiggle", t: 1.2 }, mic: { a: "sway", t: 1.4 }, game: { a: "shake", t: 0.35 }, foguete: { a: "shake", t: 0.22 },
};

/** Cada avatar inclina um pouco para um lado: a fileira de figurinhas de uma mesma ação não fica idêntica. */
const TILT: Partial<Record<StickerAction, number>> = { oi: -7, joinha: 6, haha: -9, amei: 5, gg: -4, zzz: 10, cafe: -5, pipoca: 5, festa: -3, mic: 6, game: -6, foguete: 8 };

interface StickerArtProps {
  /** "s:rigel.oi" ou "r:voz-1h". */
  id: string;
  /** Figurinha rara ainda não conquistada: aparece escurecida, com um cadeado. */
  locked?: boolean;
  /** Tamanho e posição, por exemplo "h-24 w-24". */
  className?: string;
}

/** Só anima enquanto a figurinha está na tela: uma lista longa não deixa dezenas de animações rodando fora de vista. */
function useOnScreen() {
  const ref = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState(true);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setLive(entry.isIntersecting);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, live };
}

/** Desenha uma figurinha. Um id desconhecido vira um quadradinho com "?". */
export default function StickerArt({ id, locked = false, className = "h-24 w-24" }: StickerArtProps) {
  const uid = useId().replace(/:/g, "");
  const { ref, live } = useOnScreen();
  const parsed = parseStickerId(id);
  const label = stickerTitle(id);

  if (!parsed) {
    return (
      <svg viewBox="0 0 128 128" role="img" aria-label="Figurinha desconhecida" className={className}>
        <rect x="14" y="14" width="100" height="100" rx="18" fill="#1E293B" stroke="#475569" strokeWidth="3" />
        <text x="64" y="78" fontFamily={FONT} fontWeight="800" fontSize="40" textAnchor="middle" fill="#94A3B8">?</text>
      </svg>
    );
  }

  if (parsed.kind === "free") {
    const index = STICKER_AVATARS.indexOf(parsed.avatar);
    const flip = index % 2 === 1;
    const tilt = (TILT[parsed.action] ?? 0) * (flip ? -1 : 1);
    const color = avatarColor(parsed.avatar);
    const caption = ACTIONS[parsed.action].caption;
    return (
      <svg ref={ref} viewBox="0 0 128 128" role="img" aria-label={label} className={`stk ${className}`} data-live={live}>
        <title>{label}</title>
        <defs>
          <clipPath id={`${uid}-c`}>
            <circle cx="64" cy="58" r="41" />
          </clipPath>
        </defs>
        <circle cx="66" cy="62" r="52" fill="#000" opacity="0.22" />
        <circle cx="64" cy="58" r="52" fill="#fff" />
        <circle cx="64" cy="58" r="44" fill={color} />
        <g clipPath={`url(#${uid}-c)`}>
          <g transform={`rotate(${tilt} 64 58)`}>
            <K a={PORTRAIT_ANIM[parsed.action].a} t={PORTRAIT_ANIM[parsed.action].t} d={(index % 5) * 0.17} o="64px 58px">
              <Portrait avatar={parsed.avatar} cx={64} cy={58} r={48} uid={uid} />
            </K>
          </g>
        </g>
        <Props action={parsed.action} flip={flip} />
        <g>
          <rect x="22" y="99" width="84" height="22" rx="11" fill="#0F172A" stroke="#fff" strokeWidth="3" />
          <text x="64" y="114.500" fontFamily={FONT} fontWeight="800" fontSize="12.500" textAnchor="middle" fill="#fff">
            {caption}
          </text>
        </g>
      </svg>
    );
  }

  // Rara: moldura holográfica, cena própria e a faixa com o nome da conquista.
  const { rare } = parsed;
  return (
    <svg ref={ref} viewBox="0 0 128 128" role="img" aria-label={locked ? `${label} (bloqueada)` : label} className={`stk ${className}`} data-live={live} data-locked={locked}>
      <title>{locked ? `${label} (bloqueada)` : label}</title>
      <defs>
        <linearGradient id={`${uid}-h`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="0.35" stopColor="#A78BFA" />
          <stop offset="0.65" stopColor="#F472B6" />
          <stop offset="1" stopColor="#FBBF24" />
        </linearGradient>
        <radialGradient id={`${uid}-s`} cx="50%" cy="40%" r="70%">
          <stop offset="0" stopColor="#312E81" />
          <stop offset="1" stopColor="#0B1020" />
        </radialGradient>
        <clipPath id={`${uid}-c`}>
          <circle cx="64" cy="56" r="37" />
        </clipPath>
      </defs>
      <circle cx="66" cy="60" r="54" fill="#000" opacity="0.25" />
      <circle cx="64" cy="56" r="54" fill="#fff" />
      <K a="spin" t={10} o="64px 56px">
        <circle cx="64" cy="56" r="50" fill={`url(#${uid}-h)`} />
      </K>
      <circle cx="64" cy="56" r="45" fill={`url(#${uid}-s)`} />
      <g fill="#fff">
        <K a="blink" t={2.2}><circle cx="30" cy="30" r="1" opacity="0.8" /></K>
        <K a="blink" t={2.2} d={0.7}><circle cx="98" cy="40" r="1.100" opacity="0.7" /></K>
        <K a="blink" t={2.2} d={1.4}><circle cx="26" cy="78" r="0.9" opacity="0.7" /></K>
        <K a="blink" t={2.2} d={0.3}><circle cx="100" cy="82" r="1" opacity="0.8" /></K>
      </g>
      <g clipPath={`url(#${uid}-c)`}>
        <Portrait avatar={rare.avatar} cx={64} cy={56} r={40} uid={uid} />
      </g>
      <RareScene id={rare.id} />
      <g>
        <rect x="8" y="6" width="38" height="14" rx="7" fill="#FBBF24" stroke={OUT} strokeWidth="1.600" />
        <text x="27" y="16" fontFamily={FONT} fontWeight="900" fontSize="8.500" textAnchor="middle" fill={OUT}>★ RARA</text>
      </g>
      <rect x="10" y="103" width="108" height="20" rx="10" fill="#0F172A" stroke={`url(#${uid}-h)`} strokeWidth="3" />
      <text x="64" y="116.500" fontFamily={FONT} fontWeight="800" fontSize={rare.name.length > 18 ? 8.500 : rare.name.length > 14 ? 9.500 : 11} textAnchor="middle" fill="#fff">
        {rare.name}
      </text>
      {locked && (
        <g>
          <circle cx="64" cy="56" r="50" fill="#0B1020" opacity="0.86" />
          <rect x="50" y="52" width="28" height="22" rx="5" fill="#94A3B8" stroke="#fff" strokeWidth="2.200" />
          <path d="M55 52v-7a9 9 0 0 1 18 0v7" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          <circle cx="64" cy="62" r="3" fill="#1E293B" />
        </g>
      )}
    </svg>
  );
}
