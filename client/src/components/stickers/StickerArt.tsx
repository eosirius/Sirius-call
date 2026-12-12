import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BareContext, isOrionId, orionInfo } from "../../lib/avatars/orion";
import { bustOf, type Bust } from "../../lib/stickers/bust";
import { ACTIONS, avatarColor, parseStickerId, stickerTitle, type StickerAction, type StickerAvatarId } from "../../lib/stickers/catalog";

// A arte das figurinhas, em SVG (128 x 128). Cada figurinha é um avatar SOLTO (sem círculo nem fundo), recortado, com uma borda
// branca de adesivo ao redor e braços e mãos desenhados em volta, fazendo a ação: acenando, mandando joinha, tomando café,
// comendo pipoca, falando no microfone, segurando o controle... e uma faixa com o texto embaixo. As peças se mexem em loop
// (veja <K> e o bloco "Figurinhas animadas" em styles/index.css). As raras são o avatar da conquista com uma moldura
// holográfica, a cena da conquista e a faixa com o nome.
// O busto (avatar recortado) vem de lib/stickers/bust.ts. As cores aqui são do DESENHO (como nos bonecos), não da interface.

const OUT = "#1E1B2E"; // contorno
const FONT = "system-ui, 'Segoe UI', Roboto, sans-serif";
const stroke = { stroke: OUT, strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** O busto fica a 1,56x e deslocado: o retrato de 64 x 64 vira ~100 x 100 dentro da figurinha de 128 x 128. */
const BX = 14;
const BY = 4;
const BS = 1.56;
const BUST = `translate(${BX} ${BY}) scale(${BS})`;
/** Ombros (no sistema da figurinha), de onde saem os braços. */
const SHOULDER_R: [number, number] = [97, 93];
const SHOULDER_L: [number, number] = [31, 93];

type Anim = "lift" | "wave" | "bob" | "hop" | "breathe" | "sway" | "pop" | "floatup" | "twinkle" | "fall" | "drip" | "shake" | "laugh" | "flame" | "blink" | "pulse" | "sip" | "spin" | "grow" | "flag" | "burst" | "wiggle";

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


function Heart({ x, y, s = 1, rot = 0 }: { x: number; y: number; s?: number; rot?: number }) {
  return <path transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} d="M0 5C-11-3-7-12 0-6C7-12 11-3 0 5Z" fill="#F43F5E" stroke="#9F1239" strokeWidth="1.3" strokeLinejoin="round" />;
}

function Sparkle({ x, y, s = 1, fill = "#FEF08A" }: { x: number; y: number; s?: number; fill?: string }) {
  return <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-5C.4-1.4 1.4-.4 5 0 1.4.4.4 1.4 0 5-.4 1.4-1.4.4-5 0-1.4-.4-.4-1.4 0-5Z" fill={fill} />;
}

// ---- Braços, mãos e adereços --------------------------------------------------------------------------
// Cada peça se desenha em duas camadas: "back" (só o recorte branco, atrás do avatar) e "front" (a peça em si, na frente).

type Layer = "back" | "front";

interface Look {
  skin: readonly [string, string];
  sleeve: string;
}

const LIMB = 12;

/** Um braço: um traço grosso na cor da manga, com contorno. */
function Limb({ d, look, layer, w = LIMB }: { d: string; look: Look; layer: Layer; w?: number }) {
  if (layer === "back") return <path d={d} fill="none" stroke="#fff" strokeWidth={w + 9} strokeLinecap="round" strokeLinejoin="round" />;
  return (
    <>
      <path d={d} fill="none" stroke={OUT} strokeWidth={w + 2.6} strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
      <path d={d} fill="none" stroke={look.sleeve} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" opacity="0.14" transform="translate(-2 -1)" />
    </>
  );
}

type HandKind = "open" | "fist" | "thumb" | "grip";

/** Uma mão (a ponta do braço), com o punho em (x, y) apontando para cima; `rot` gira em graus. */
function Hand({ x, y, kind, rot = 0, s = 1, look, layer }: { x: number; y: number; kind: HandKind; rot?: number; s?: number; look: Look; layer: Layer }) {
  if (layer === "back") return <circle cx={x} cy={y - 4 * s} r={11.5 * s} fill="#fff" />;
  const f = { fill: look.skin[0], stroke: OUT, strokeWidth: 1.3, strokeLinejoin: "round" as const };
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      {kind === "open" && (
        <>
          <rect x="-17" y="-7" width="6" height="13" rx="3" transform="rotate(-38 -14 0)" {...f} />
          {[[-11, 13], [-4.4, 17], [2.2, 16], [8.8, 12]].map(([fx, h]) => (
            <rect key={fx} x={fx} y={-9 - h} width="5.6" height={h + 6} rx="2.8" {...f} />
          ))}
          <rect x="-12" y="-9" width="24" height="20" rx="8" {...f} />
          <path d="M-12 4q12 5 24 0" fill="none" stroke={look.skin[1]} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        </>
      )}
      {kind === "thumb" && (
        <>
          <rect x="-3" y="-23" width="7" height="17" rx="3.5" {...f} />
          <rect x="-10" y="-9" width="20" height="19" rx="7.5" {...f} />
          <path d="M-9 -2h18M-9 3.500h18" stroke={OUT} strokeWidth="1" opacity="0.4" fill="none" />
        </>
      )}
      {(kind === "fist" || kind === "grip") && (
        <>
          <rect x="-9" y="-8" width="18" height="17" rx="7" {...f} />
          <path d="M-4.500 -8v5.500M0 -8v5.500M4.500 -8v5.500" stroke={OUT} strokeWidth="1" opacity="0.45" fill="none" strokeLinecap="round" />
        </>
      )}
    </g>
  );
}

/** Um adereço solto: no "back" vira um balão branco (o recorte), no "front" desenha o objeto. */
function Item({ layer, cut, children }: { layer: Layer; cut: ReactNode; children: ReactNode }) {
  return <>{layer === "back" ? cut : children}</>;
}

const Cut = (p: { cx: number; cy: number; r: number }) => <circle cx={p.cx} cy={p.cy} r={p.r} fill="#fff" />;

function Trophy({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-9-16h18v9c0 8-4 12-9 12s-9-4-9-12Z" fill="#FBBF24" {...stroke} />
      <path d="M-9-12h-6q-1 8 6 10M9-12h6q1 8-6 10" fill="none" stroke="#B45309" strokeWidth="2.200" strokeLinecap="round" />
      <rect x="-2.500" y="5" width="5" height="7" fill="#F59E0B" {...stroke} />
      <rect x="-8" y="12" width="16" height="6" rx="2" fill="#92400E" {...stroke} />
      <path d="M-4-12q0 6 2 8" stroke="#FEF3C7" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Mug({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M10-4h5a6 6 0 0 1 0 12h-5" fill="none" stroke={OUT} strokeWidth="5" strokeLinecap="round" />
      <path d="M10-4h5a6 6 0 0 1 0 12h-5" fill="none" stroke="#fff" strokeWidth="2.400" strokeLinecap="round" />
      <path d="M-11-9h22v14c0 6-5 10-11 10s-11-4-11-10Z" fill="#fff" {...stroke} />
      <ellipse cx="0" cy="-9" rx="11" ry="3" fill="#78350F" {...stroke} />
      <path d="M-6 0q0 7 3 10" stroke="#CBD5E1" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Popcorn({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {[[-9, -10, 0], [0, -14, 0.3], [9, -10, 0.6], [-4, -7, 0.15], [5, -6, 0.45]].map(([px, py, d]) => (
        <K key={`${px}${py}`} a="hop" d={d} t={1.1}>
          <circle cx={px} cy={py} r="5.400" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.300" />
        </K>
      ))}
      <path d="M-12-4h24l-3.500 24h-17Z" fill="#fff" {...stroke} />
      <path d="M-6-4l-1.500 24M0-4v24M6-4l1.500 24" stroke="#EF4444" strokeWidth="4.500" />
      <path d="M-12-4h24l-3.500 24h-17Z" fill="none" {...stroke} />
    </g>
  );
}

function Mic({ x, y, rot = -24, s = 1 }: { x: number; y: number; rot?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <rect x="-3.500" y="4" width="7" height="22" rx="3.500" fill="#334155" {...stroke} />
      <rect x="-5.500" y="0" width="11" height="6" rx="2" fill="#94A3B8" {...stroke} />
      <circle cx="0" cy="-8" r="10" fill="#CBD5E1" {...stroke} />
      <path d="M-9-8h18M-7-13h14M-7-3h14M0-18v20" stroke="#64748B" strokeWidth="1.200" fill="none" />
    </g>
  );
}

function Pad({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-20-6a10 10 0 0 1 10-8h20a10 10 0 0 1 10 8l5 12a7 7 0 0 1-12 5l-4-5h-18l-4 5a7 7 0 0 1-12-5Z" fill="#475569" {...stroke} />
      <path d="M-13-3v8M-17 1h8" stroke="#fff" strokeWidth="2.600" strokeLinecap="round" />
      <K a="blink" t={0.6}><circle cx="12" cy="-3" r="2.700" fill="#F43F5E" stroke={OUT} strokeWidth="1" /></K>
      <K a="blink" t={0.6} d={0.2}><circle cx="18" cy="2" r="2.700" fill="#34D399" stroke={OUT} strokeWidth="1" /></K>
      <K a="blink" t={0.6} d={0.4}><circle cx="6" cy="2" r="2.700" fill="#FACC15" stroke={OUT} strokeWidth="1" /></K>
    </g>
  );
}

function Rocket({ x, y, rot = 35, s = 1 }: { x: number; y: number; rot?: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <K a="flame" o="0px 12px">
        <path d="M-4 12Q0 30 4 12Z" fill="#FB923C" stroke="#C2410C" strokeWidth="1.200" />
        <path d="M-2 12Q0 22 2 12Z" fill="#FDE047" />
      </K>
      <path d="M-6 3-14 15-6 12ZM6 3 14 15 6 12Z" fill="#EF4444" {...stroke} />
      <path d="M0-21C9-13 10 5 6 12h-12C-10 5-9-13 0-21Z" fill="#fff" {...stroke} />
      <path d="M0-21C4-18 6-15 6.500-11h-13C-6-15-4-18 0-21Z" fill="#EF4444" {...stroke} />
      <circle cx="0" cy="-4" r="4.200" fill="#38BDF8" {...stroke} />
    </g>
  );
}

function PartyHat({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(-10) scale(${s})`}>
      <path d="M-15 16 0-22 15 16Z" fill="#A855F7" {...stroke} />
      <path d="M-9 4 8 4M-12 11h24" stroke="#FDE047" strokeWidth="3" strokeLinecap="round" />
      <circle cx="0" cy="-23" r="4.500" fill="#FDE047" {...stroke} />
      <rect x="-17" y="14" width="34" height="6" rx="3" fill="#EC4899" {...stroke} />
    </g>
  );
}

/** A máscara de dormir sobre os olhos (e dois olhinhos fechados), no sistema do busto. */
function SleepMask({ bust }: { bust: Bust }) {
  const [[x1, y1], [x2, y2]] = bust.eyes;
  const sep = Math.hypot(x2 - x1, y2 - y1);
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return (
    <g transform={`translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${angle})`}>
      <rect x={-(sep / 2 + 6.5)} y="-5" width={sep + 13} height="10" rx="5" fill="#312E81" stroke="#C7D2FE" strokeWidth="0.8" />
      <path d={`M${-sep / 2 - 3} 0.6q3 2.8 6 0M${sep / 2 - 3} 0.6q3 2.8 6 0`} fill="none" stroke="#A5B4FC" strokeWidth="1" strokeLinecap="round" />
    </g>
  );
}

/** Lágrimas de rir saindo dos olhos (no sistema do busto). */
function Tears({ bust }: { bust: Bust }) {
  return (
    <>
      {bust.eyes.map(([ex, ey], i) => (
        <K key={i} a="drip" d={i * 0.45} t={1.1}>
          <path transform={`translate(${ex + (i === 0 ? -3.4 : 3.4)} ${ey + 5.5}) scale(0.55)`} d="M0-8C5-1 6 4 0 7-6 4-5-1 0-8Z" fill="#7DD3FC" stroke="#0369A1" strokeWidth="1.600" strokeLinejoin="round" />
        </K>
      ))}
    </>
  );
}

// ---- As poses das figurinhas livres ----------------------------------------------------------------------

/** Os braços, as mãos e os adereços de cada ação. `layer` é "back" (recorte branco) ou "front" (o desenho). */
function Pose({ action, layer, look, bust }: { action: StickerAction; layer: Layer; look: Look; bust: Bust }) {
  const L = layer;
  const [rx, ry] = SHOULDER_R;
  const [lx, ly] = SHOULDER_L;
  switch (action) {
    case "oi":
      return (
        <>
          <K a="wave" o={`${rx}px ${ry}px`}>
            <Limb look={look} d={`M${rx} ${ry}Q112 84 107 62`} layer={L} />
            <Hand layer={L} look={look} kind="open" x={107} y={52} rot={6} s={0.85} />
          </K>
          <K a="pop" t={1.6} o="26px 20px">
            <Item layer={L} cut={<rect x="5" y="4" width="42" height="28" rx="12" fill="#fff" />}>
              <path d="M10 8h32a8 8 0 0 1 8 8v6a8 8 0 0 1-8 8H30l-8 7 1-7H10a8 8 0 0 1-8-8v-6a8 8 0 0 1 8-8Z" transform="translate(3 -1)" fill="#fff" {...stroke} />
              <text x="29" y="27" fontFamily={FONT} fontWeight="900" fontSize="15" textAnchor="middle" fill={OUT}>Oi!</text>
            </Item>
          </K>
        </>
      );
    case "joinha":
      return (
        <>
          <K a="pop" o={`${rx + 8}px 70px`}>
            <Limb look={look} d={`M${rx} ${ry}Q110 90 108 72`} layer={L} />
            <Hand layer={L} look={look} kind="thumb" x={108} y={64} rot={4} />
          </K>
          <K a="twinkle" c><Item layer={L} cut={null}><Sparkle x={118} y={34} s={1.2} /></Item></K>
          <K a="twinkle" c d={0.6}><Item layer={L} cut={null}><Sparkle x={96} y={30} s={0.8} fill="#fff" /></Item></K>
        </>
      );
    case "haha":
      return (
        <>
          <K a="laugh" t={0.5} o="40px 96px">
            <Limb look={look} d={`M${lx} ${ly}Q18 108 44 98`} layer={L} />
            <Hand layer={L} look={look} kind="fist" x={46} y={98} rot={-80} />
          </K>
          <K a="laugh" t={0.5} d={0.2} o="88px 96px">
            <Limb look={look} d={`M${rx} ${ry}Q110 108 84 98`} layer={L} />
            <Hand layer={L} look={look} kind="fist" x={82} y={98} rot={80} />
          </K>
          <K a="pop" t={0.5} o="100px 18px">
            <Item layer={L} cut={<rect x="78" y="6" width="44" height="22" rx="10" fill="#fff" />}>
              <g transform="rotate(10 100 20)" fontFamily={FONT} fontWeight="900" fontSize="14" textAnchor="middle" fill="#FDE047" stroke={OUT} strokeWidth="3" paintOrder="stroke">
                <text x="100" y="24">HA HA</text>
              </g>
            </Item>
          </K>
        </>
      );
    case "amei":
      return (
        <>
          <Limb look={look} d={`M${lx} ${ly}Q28 104 46 96`} layer={L} />
          <Limb look={look} d={`M${rx} ${ry}Q100 104 82 96`} layer={L} />
          <K a="pop" t={1.2} o="64px 88px">
            <Item layer={L} cut={<Cut cx={64} cy={96} r={25} />}>
              <Heart x={64} y={98} s={2.6} />
              <path d="M53 88q-4 3-3 8" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
            </Item>
          </K>
          <Hand layer={L} look={look} kind="grip" x={44} y={96} rot={-70} />
          <Hand layer={L} look={look} kind="grip" x={84} y={96} rot={70} />
          <K a="floatup" t={2.6}><Item layer={L} cut={<Cut cx={110} cy={44} r={9} />}><Heart x={110} y={46} s={1.2} rot={12} /></Item></K>
          <K a="floatup" t={2.6} d={0.9}><Item layer={L} cut={<Cut cx={20} cy={50} r={8} />}><Heart x={20} y={52} s={1} rot={-14} /></Item></K>
          <K a="floatup" t={2.6} d={1.8}><Item layer={L} cut={<Cut cx={114} cy={70} r={6} />}><Heart x={114} y={72} s={0.7} rot={8} /></Item></K>
        </>
      );
    case "gg":
      return (
        <>
          <K a="bob" t={1.2}>
            <Limb look={look} d={`M${rx} ${ry}Q108 90 106 74`} layer={L} />
            <Item layer={L} cut={<Cut cx={106} cy={50} r={20} />}>
              <Trophy x={106} y={52} s={1.35} />
            </Item>
            <Hand layer={L} look={look} kind="grip" x={106} y={74} />
          </K>
          <K a="twinkle" c><Item layer={L} cut={null}><Sparkle x={120} y={26} s={1.1} /></Item></K>
          <K a="twinkle" c d={0.7}><Item layer={L} cut={null}><Sparkle x={90} y={26} s={0.8} fill="#fff" /></Item></K>
        </>
      );
    case "zzz":
      return (
        <>
          <K a="wiggle" t={3.2} o={`${lx}px ${ly}px`}>
            <Limb look={look} d={`M${lx} ${ly}Q24 86 36 76`} layer={L} />
            <Hand layer={L} look={look} kind="fist" x={38} y={74} rot={50} />
          </K>
          <g fontFamily={FONT} fontWeight="900" textAnchor="middle" fill="#E0F2FE" stroke="#1E3A8A" strokeWidth="3" paintOrder="stroke">
            <K a="floatup" t={3}><Item layer={L} cut={<Cut cx={104} cy={32} r={9} />}><text x="104" y="38" fontSize="17">Z</text></Item></K>
            <K a="floatup" t={3} d={1}><Item layer={L} cut={<Cut cx={116} cy={20} r={7} />}><text x="116" y="25" fontSize="13">z</text></Item></K>
            <K a="floatup" t={3} d={2}><Item layer={L} cut={<Cut cx={124} cy={10} r={5} />}><text x="124" y="14" fontSize="10">z</text></Item></K>
          </g>
          <K a="breathe" t={4} o="18px 16px"><Item layer={L} cut={<Cut cx={18} cy={18} r={13} />}><path d="M12 8a11 11 0 1 0 11 11 8.500 8.500 0 0 1-11-11Z" fill="#FDE68A" {...stroke} /></Item></K>
          <K a="twinkle" c><Item layer={L} cut={null}><Sparkle x={34} y={12} s={0.8} fill="#fff" /></Item></K>
        </>
      );
    case "cafe":
      return (
        <>
          <K a="lift" t={3.2} o={`${rx}px ${ry}px`}>
            <Limb look={look} d={`M${rx} ${ry}Q108 86 100 72`} layer={L} />
            <Item layer={L} cut={<Cut cx={96} cy={60} r={17} />}>
              <Mug x={95} y={62} s={1.15} />
              <K a="floatup" t={2} o="0px 0px"><path d="M91 46q-4-5 0-9t0-8" fill="none" stroke="#fff" strokeWidth="2.400" strokeLinecap="round" /></K>
              <K a="floatup" t={2} d={0.9}><path d="M99 46q-4-5 0-9t0-8" fill="none" stroke="#fff" strokeWidth="2.400" strokeLinecap="round" /></K>
            </Item>
            <Hand layer={L} look={look} kind="grip" x={109} y={70} rot={-10} />
          </K>
        </>
      );
    case "pipoca":
      return (
        <>
          <Limb look={look} d={`M${lx} ${ly}Q26 104 42 100`} layer={L} />
          <Limb look={look} d={`M${rx} ${ry}Q102 104 86 100`} layer={L} />
          <Item layer={L} cut={<rect x="42" y="68" width="44" height="44" rx="14" fill="#fff" />}>
            <Popcorn x={64} y={95} s={1.45} />
          </Item>
          <Hand layer={L} look={look} kind="grip" x={42} y={98} rot={-80} />
          <Hand layer={L} look={look} kind="grip" x={86} y={98} rot={80} />
        </>
      );
    case "festa":
      return (
        <>
          <K a="wave" t={0.7} o={`${lx}px ${ly}px`}>
            <Limb look={look} d={`M${lx} ${ly}Q16 84 21 62`} layer={L} />
            <Hand layer={L} look={look} kind="open" x={21} y={52} rot={-6} s={0.85} />
          </K>
          <K a="wave" t={0.7} d={0.3} o={`${rx}px ${ry}px`}>
            <Limb look={look} d={`M${rx} ${ry}Q112 84 108 62`} layer={L} />
            <Hand layer={L} look={look} kind="open" x={108} y={52} rot={6} s={0.85} />
          </K>
          <K a="wiggle" t={1.4} o={`64px ${Math.max(BY + bust.top * BS + 6, 25)}px`}>
            <Item layer={L} cut={<Cut cx={64} cy={Math.max(BY + bust.top * BS + 4, 25) - 8} r={17} />}>
              <PartyHat x={64} y={Math.max(BY + bust.top * BS + 6, 25)} s={0.8} />
            </Item>
          </K>
          {[[8, 20, "#F43F5E", 0], [120, 18, "#38BDF8", 0.5], [30, 6, "#FDE047", 1], [98, 8, "#34D399", 1.5], [14, 40, "#A855F7", 0.25], [116, 40, "#F97316", 0.75], [50, 4, "#38BDF8", 1.2], [80, 2, "#FDE047", 1.8]].map(([x, y, c, d]) => (
            <K key={`${x}${y}`} a="fall" d={Number(d)} t={2.6}>
              <Item layer={L} cut={null}>
                <rect x={Number(x)} y={Number(y)} width="5" height="9" rx="1.500" fill={String(c)} transform={`rotate(${Number(x) * 3} ${Number(x)} ${Number(y)})`} />
              </Item>
            </K>
          ))}
        </>
      );
    case "mic":
      return (
        <>
          <K a="wiggle" t={1.2} o={`${rx}px ${ry}px`}>
            <Limb look={look} d={`M${rx} ${ry}Q103 86 94 76`} layer={L} />
            <Item layer={L} cut={<Cut cx={84} cy={64} r={15} />}>
              <Mic x={84} y={62} rot={-30} s={1.1} />
            </Item>
            <Hand layer={L} look={look} kind="grip" x={92} y={78} rot={-30} />
          </K>
          <g fontFamily={FONT} fontWeight="900" fill="#FDE047" stroke={OUT} strokeWidth="2.600" paintOrder="stroke" textAnchor="middle">
            <K a="floatup" t={2.2}><Item layer={L} cut={<Cut cx={112} cy={40} r={8} />}><text x="112" y="46" fontSize="18">♪</text></Item></K>
            <K a="floatup" t={2.2} d={1.1}><Item layer={L} cut={<Cut cx={18} cy={44} r={8} />}><text x="18" y="50" fontSize="16">♫</text></Item></K>
          </g>
        </>
      );
    case "game":
      return (
        <>
          <Limb look={look} d={`M${lx} ${ly}Q24 104 46 98`} layer={L} />
          <Limb look={look} d={`M${rx} ${ry}Q104 104 82 98`} layer={L} />
          <K a="wiggle" t={0.5} o="64px 94px">
            <Item layer={L} cut={<rect x="34" y="72" width="60" height="30" rx="14" fill="#fff" />}>
              <Pad x={64} y={90} s={1.3} />
            </Item>
          </K>
          <Hand layer={L} look={look} kind="grip" x={45} y={92} rot={-80} s={0.9} />
          <Hand layer={L} look={look} kind="grip" x={83} y={92} rot={80} s={0.9} />
        </>
      );
    case "foguete":
      return (
        <>
          <K a="shake">
            <Limb look={look} d={`M${rx} ${ry}Q108 84 104 66`} layer={L} />
            <Item layer={L} cut={<Cut cx={104} cy={42} r={20} />}>
              <Rocket x={104} y={44} rot={30} s={1.25} />
            </Item>
            <Hand layer={L} look={look} kind="grip" x={104} y={66} rot={0} />
          </K>
          <K a="twinkle" c><Item layer={L} cut={null}><Sparkle x={80} y={22} s={0.9} /></Item></K>
          <K a="twinkle" c d={0.7}><Item layer={L} cut={null}><Sparkle x={14} y={30} s={1} fill="#fff" /></Item></K>
        </>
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

/** O avatar recortado (sem fundo), no sistema de 64 x 64 do busto. */
function BustArt({ avatar, bust, uid }: { avatar: StickerAvatarId; bust: Bust; uid: string }) {
  if (bust.image) return <image href={bust.image} x="0" y="0" width="64" height="64" />;
  if (isOrionId(avatar)) {
    const { Art } = orionInfo(avatar);
    return (
      <BareContext.Provider value={true}>
        <Art u={uid} />
      </BareContext.Provider>
    );
  }
  return null;
}

/** O que o avatar faz com o corpo em cada ação (além dos braços): respira, balança, ri, treme. */
const BUST_ANIM: Record<StickerAction, { a: Anim; t?: number }> = {
  oi: { a: "bob", t: 1.4 }, joinha: { a: "breathe", t: 1.2 }, haha: { a: "laugh", t: 0.45 }, amei: { a: "breathe", t: 1.5 },
  gg: { a: "bob", t: 1.2 }, zzz: { a: "sway", t: 3.6 }, cafe: { a: "bob", t: 2.8 }, pipoca: { a: "laugh", t: 0.9 },
  festa: { a: "wiggle", t: 1.2 }, mic: { a: "sway", t: 1.4 }, game: { a: "shake", t: 0.35 }, foguete: { a: "shake", t: 0.22 },
};

interface StickerArtProps {
  /** "s:rigel.oi" ou "r:voz-1h". */
  id: string;
  /** Figurinha rara ainda não conquistada: o avatar fica escuro, com um cadeado. */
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

  const avatar = parsed.kind === "free" ? parsed.avatar : parsed.rare.avatar;
  const bust = bustOf(avatar);
  const look: Look = { skin: bust.skin, sleeve: bust.sleeve };
  const accent = avatarColor(avatar);

  if (parsed.kind === "free") {
    const { action } = parsed;
    const anim = BUST_ANIM[action];
    return (
      <svg ref={ref} viewBox="0 0 128 128" role="img" aria-label={label} className={`stk ${className}`} data-live={live}>
        <title>{label}</title>
        <defs>
          <clipPath id={`${uid}-k`}>
            <rect x="-10" y="-10" width="148" height="129" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${uid}-k)`}>
          <Pose action={action} layer="back" look={look} bust={bust} />
          <g transform={BUST}>
            <K a={anim.a} t={anim.t} o="32px 52px">
              <path d={bust.cut} fill="#000" opacity="0.25" transform="translate(0.8 1.2)" />
              <path d={bust.cut} fill="#fff" />
              <BustArt avatar={avatar} bust={bust} uid={uid} />
              {action === "zzz" && <SleepMask bust={bust} />}
              {action === "haha" && <Tears bust={bust} />}
            </K>
          </g>
          <Pose action={action} layer="front" look={look} bust={bust} />
        </g>
        <g>
          <rect x="14" y="102" width="100" height="21" rx="10.500" fill="#F8FAFC" stroke={accent} strokeWidth="2.600" />
          <text x="64" y="117" fontFamily={FONT} fontWeight="800" fontSize="12.500" textAnchor="middle" fill="#0F172A">
            {ACTIONS[action].caption}
          </text>
        </g>
      </svg>
    );
  }

  // Rara: o avatar da conquista com moldura holográfica, a cena própria e a faixa com o nome da conquista.
  const { rare } = parsed;
  const text = locked ? `${label} (bloqueada)` : label;
  return (
    <svg ref={ref} viewBox="0 0 128 128" role="img" aria-label={text} className={`stk ${className}`} data-live={live} data-locked={locked}>
      <title>{text}</title>
      <defs>
        <linearGradient id={`${uid}-h`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22D3EE" />
          <stop offset="0.35" stopColor="#A78BFA" />
          <stop offset="0.65" stopColor="#F472B6" />
          <stop offset="1" stopColor="#FBBF24" />
        </linearGradient>
        <clipPath id={`${uid}-k`}>
          <rect x="-10" y="-10" width="148" height="129" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${uid}-k)`}>
        <g transform={BUST}>
          <K a="breathe" t={3.4} o="32px 52px">
            <path d={bust.cut} fill="#000" opacity="0.25" transform="translate(0.8 1.2)" />
            <path d={bust.cut} fill="#fff" stroke={`url(#${uid}-h)`} strokeWidth="2.200" strokeLinejoin="round" />
            <BustArt avatar={avatar} bust={bust} uid={uid} />
            {locked && <path d={bust.cut} fill="#0B1020" opacity="0.88" />}
          </K>
        </g>
        {!locked && <RareScene id={rare.id} />}
        {locked && (
          <g>
            <rect x="50" y="46" width="28" height="22" rx="5" fill="#94A3B8" stroke="#fff" strokeWidth="2.200" />
            <path d="M55 46v-7a9 9 0 0 1 18 0v7" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
            <circle cx="64" cy="56" r="3" fill="#1E293B" />
          </g>
        )}
      </g>
      <g>
        <rect x="8" y="6" width="38" height="14" rx="7" fill="#FBBF24" stroke={OUT} strokeWidth="1.600" />
        <text x="27" y="16" fontFamily={FONT} fontWeight="900" fontSize="8.500" textAnchor="middle" fill={OUT}>★ RARA</text>
      </g>
      <rect x="10" y="102" width="108" height="21" rx="10.500" fill="#0F172A" stroke={`url(#${uid}-h)`} strokeWidth="3" />
      <text x="64" y="116.500" fontFamily={FONT} fontWeight="800" fontSize={rare.name.length > 18 ? 8.500 : rare.name.length > 14 ? 9.500 : 11} textAnchor="middle" fill="#fff">
        {rare.name}
      </text>
    </svg>
  );
}
