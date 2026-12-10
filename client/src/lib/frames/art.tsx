import type { ComponentType, CSSProperties, ReactNode } from "react";
import type { FrameId } from "./catalog";

// A arte das molduras: um SVG de 100x100 que cobre o avatar e passa um pouco da borda.
// O avatar ocupa o círculo central (raio ~40); as molduras vivem na faixa de raio 41 a 49.
// - fw1 é estática. fm1 a fm12 se mexem, só com opacity e transform (classes fx-* em styles/index.css, todas com .fx-anim).
// - `animated = false` desenha o mesmo quadro parado (usado no histórico do chat e em tamanhos pequenos).
// - Cada moldura nova é mais elaborada que a anterior: mais camadas, mais movimento, mais brilho.

const C = 50;

interface FrameProps {
  /** Prefixo único para ids de gradiente (o mesmo desenho pode aparecer duas vezes na tela). */
  u: string;
  animated: boolean;
}

// ---- Ferramentas ---------------------------------------------------------------------------------

function sparkPath(cx: number, cy: number, r: number, pinch = 0.2): string {
  const k = r * pinch;
  return `M${cx} ${cy - r}L${cx + k} ${cy - k}L${cx + r} ${cy}L${cx + k} ${cy + k}L${cx} ${cy + r}L${cx - k} ${cy + k}L${cx - r} ${cy}L${cx - k} ${cy - k}Z`;
}

function polar(r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + Math.cos(a) * r, C + Math.sin(a) * r];
}

function fx(on: boolean, name: string, seconds: number, extra: CSSProperties = {}): { className?: string; style?: CSSProperties } {
  if (!on) return {};
  return { className: `fx-anim fx-${name}`, style: { animationDuration: `${seconds}s`, ...extra } };
}

/** Gira o conteúdo em volta do centro. */
function Spin({ on, seconds, reverse = false, children }: { on: boolean; seconds: number; reverse?: boolean; children: ReactNode }) {
  return <g {...fx(on, "spin", seconds, { animationDirection: reverse ? "reverse" : "normal" })}>{children}</g>;
}

/** Respira: opacidade e um pouco de tamanho. */
function Breathe({ on, seconds, delay = 0, children }: { on: boolean; seconds: number; delay?: number; children: ReactNode }) {
  return <g {...fx(on, "breathe", seconds, { animationDelay: `-${delay}s` })}>{children}</g>;
}

/** Onda que nasce no avatar e some ao crescer. */
function Ripple({ on, seconds, delay, r = 41, color }: { on: boolean; seconds: number; delay: number; r?: number; color: string }) {
  return (
    <circle
      cx={C}
      cy={C}
      r={r}
      fill="none"
      stroke={color}
      strokeWidth="1.2"
      opacity={on ? undefined : 0.35}
      {...fx(on, "ripple", seconds, { animationDelay: `-${delay}s` })}
    />
  );
}

function Ring({ r, color, w = 2, o = 1, dash, cap }: { r: number; color: string; w?: number; o?: number; dash?: string; cap?: "round" }) {
  return <circle cx={C} cy={C} r={r} fill="none" stroke={color} strokeWidth={w} strokeOpacity={o} strokeDasharray={dash} strokeLinecap={cap} />;
}

/** Estrelinha que pisca (só opacidade). */
function Spark({ on, x, y, r, color, delay = 0, seconds = 2.2 }: { on: boolean; x: number; y: number; r: number; color: string; delay?: number; seconds?: number }) {
  return <path d={sparkPath(x, y, r)} fill={color} {...fx(on, "twinkle", seconds, { animationDelay: `-${delay}s` })} />;
}

function Glow({ u, id, color, opacity = 1 }: { u: string; id: string; color: string; opacity?: number }) {
  return (
    <radialGradient id={`${u}-${id}`}>
      <stop offset="0.7" stopColor={color} stopOpacity="0" />
      <stop offset="0.86" stopColor={color} stopOpacity={opacity} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </radialGradient>
  );
}

// ---- Molduras ------------------------------------------------------------------------------------

/** 7 dias: aro duplo de prata, parado. */
function Silver(_: FrameProps) {
  return (
    <>
      <Ring r={44.5} color="#cbd5e1" w={2.6} />
      <Ring r={47.6} color="#94a3b8" w={0.9} o={0.7} />
    </>
  );
}

/** 1 mês: brilho de lua que respira. */
function Moonlight({ u, animated }: FrameProps) {
  return (
    <>
      <defs>
        <Glow u={u} id="g" color="#bae6fd" opacity={0.7} />
      </defs>
      <Breathe on={animated} seconds={4.5}>
        <circle cx={C} cy={C} r="49" fill={`url(#${u}-g)`} />
      </Breathe>
      <Ring r={44} color="#7dd3fc" w={2.2} />
      <circle cx={C} cy="5.6" r="2.4" fill="#f0f9ff" />
    </>
  );
}

/** 2 meses: anel tracejado girando. */
function DashedOrbit({ animated }: FrameProps) {
  return (
    <>
      <Ring r={44} color="#5eead4" w={1} o={0.5} />
      <Spin on={animated} seconds={14}>
        <Ring r={44} color="#5eead4" w={2.6} dash="9 7" cap="round" />
      </Spin>
      <Ring r={47.8} color="#99f6e4" w={0.7} o={0.45} />
    </>
  );
}

/** 3 meses: duas órbitas em direções opostas, cada uma com uma estrela. */
function TwinOrbits({ animated }: FrameProps) {
  return (
    <>
      <Ring r={43} color="#86efac" w={0.9} o={0.55} />
      <Ring r={47.2} color="#4ade80" w={0.9} o={0.45} />
      <Spin on={animated} seconds={9}>
        <circle cx={C} cy={C - 43} r="2.7" fill="#dcfce7" />
        <circle cx={C} cy={C + 43} r="1.6" fill="#86efac" />
      </Spin>
      <Spin on={animated} seconds={13} reverse>
        <circle cx={C + 47.2} cy={C} r="2.3" fill="#bbf7d0" />
        <circle cx={C - 47.2} cy={C} r="1.4" fill="#4ade80" />
      </Spin>
    </>
  );
}

/** 4 meses: um cometa dando voltas. */
function CometLoop({ animated }: FrameProps) {
  const L = 2 * Math.PI * 45;
  return (
    <>
      <Ring r={45} color="#c4b5fd" w={0.9} o={0.4} />
      <Spin on={animated} seconds={4.2}>
        <circle cx={C} cy={C} r="45" fill="none" stroke="#a78bfa" strokeWidth="3.4" strokeLinecap="round" strokeDasharray={`${L * 0.34} ${L}`} strokeOpacity="0.35" />
        <circle cx={C} cy={C} r="45" fill="none" stroke="#ddd6fe" strokeWidth="2.4" strokeLinecap="round" strokeDasharray={`${L * 0.17} ${L}`} strokeOpacity="0.85" transform={`rotate(${0.17 * 360} ${C} ${C})`} />
        <circle cx={C} cy={C - 45} r="3" fill="#fff" />
      </Spin>
    </>
  );
}

/** 5 meses: aro de aurora (verde, ciano, violeta). */
function AuroraRing({ u, animated }: FrameProps) {
  return (
    <>
      <defs>
        <linearGradient id={`${u}-a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="0.5" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
        <Glow u={u} id="g" color="#2dd4bf" opacity={0.55} />
      </defs>
      <Breathe on={animated} seconds={5}>
        <circle cx={C} cy={C} r="49" fill={`url(#${u}-g)`} />
      </Breathe>
      <Spin on={animated} seconds={10}>
        <Ring r={44.2} color={`url(#${u}-a)`} w={3.6} />
      </Spin>
      <Ring r={47.9} color="#a7f3d0" w={0.6} o={0.5} />
    </>
  );
}

/** 6 meses: oito estrelinhas que piscam, uma depois da outra. */
function StarPetals({ animated }: FrameProps) {
  return (
    <>
      <Ring r={43.6} color="#f0abfc" w={1.2} o={0.7} />
      {Array.from({ length: 8 }, (_, i) => {
        const [x, y] = polar(44.4, i * 45);
        return <Spark key={i} on={animated} x={x} y={y} r={i % 2 === 0 ? 5.2 : 3.6} color={i % 2 === 0 ? "#fdf4ff" : "#f0abfc"} delay={i * 0.28} seconds={2.4} />;
      })}
    </>
  );
}

/** 7 meses: constelação girando devagar. */
function ConstellationRing({ animated }: FrameProps) {
  const pts = [0, 38, 77, 118, 160, 205, 247, 290, 328].map((deg, i) => polar(44.5 + (i % 3 === 1 ? 2.6 : 0), deg));
  const path = `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
  return (
    <>
      <Ring r={44.5} color="#93c5fd" w={0.5} o={0.3} />
      <Spin on={animated} seconds={50}>
        <path d={path} fill="none" stroke="#bfdbfe" strokeWidth="0.9" strokeOpacity="0.8" strokeLinejoin="round" />
        {pts.map(([x, y], i) => (
          <Spark key={i} on={animated} x={x} y={y} r={i % 3 === 0 ? 4.4 : 3} color="#eff6ff" delay={i * 0.5} seconds={2.8} />
        ))}
      </Spin>
    </>
  );
}

/** 8 meses: ondas de luz saindo do avatar. */
function PulseWaves({ animated }: FrameProps) {
  return (
    <>
      <Ring r={43.2} color="#38bdf8" w={2} />
      <Ripple on={animated} seconds={3} delay={0} r={42} color="#7dd3fc" />
      <Ripple on={animated} seconds={3} delay={1} r={42} color="#7dd3fc" />
      <Ripple on={animated} seconds={3} delay={2} r={42} color="#7dd3fc" />
      <Spin on={animated} seconds={8}>
        <Ring r={46.8} color="#e0f2fe" w={1.4} dash="2 9" cap="round" />
      </Spin>
    </>
  );
}

/** 9 meses: coroa de raios dourados. */
function StarCrown({ u, animated }: FrameProps) {
  return (
    <>
      <defs>
        <linearGradient id={`${u}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <Ring r={43} color={`url(#${u}-g)`} w={2.6} />
      <Breathe on={animated} seconds={2.6}>
        {Array.from({ length: 16 }, (_, i) => {
          const deg = i * 22.5;
          const long = i % 2 === 0;
          const [x1, y1] = polar(44.6, deg);
          const [x2, y2] = polar(long ? 49.4 : 47.2, deg);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={long ? "#fff7cc" : "#fcd34d"} strokeWidth={long ? 1.7 : 1.1} strokeLinecap="round" />;
        })}
      </Breathe>
      <Spark on={animated} x={C} y={4.2} r={4.4} color="#fffbe6" seconds={1.8} />
    </>
  );
}

/** 10 meses: nuvem de nebulosa em volta do aro. */
function NebulaHalo({ u, animated }: FrameProps) {
  return (
    <>
      <defs>
        <Glow u={u} id="n1" color="#d946ef" opacity={0.75} />
        <Glow u={u} id="n2" color="#8b5cf6" opacity={0.7} />
        <Glow u={u} id="n3" color="#38bdf8" opacity={0.6} />
        <linearGradient id={`${u}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0abfc" />
          <stop offset="0.5" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#67e8f9" />
        </linearGradient>
      </defs>
      <Breathe on={animated} seconds={5.5}>
        <circle cx={C} cy={C} r="49.5" fill={`url(#${u}-n1)`} />
      </Breathe>
      <Breathe on={animated} seconds={7} delay={2.3}>
        <circle cx={C} cy={C} r="49.5" fill={`url(#${u}-n2)`} />
      </Breathe>
      <Breathe on={animated} seconds={8.5} delay={4.1}>
        <circle cx={C} cy={C} r="49.5" fill={`url(#${u}-n3)`} />
      </Breathe>
      <Spin on={animated} seconds={22}>
        <Ring r={44.3} color={`url(#${u}-r)`} w={3} />
        <Ring r={47.6} color="#f5d0fe" w={1} dash="1.5 7" cap="round" o={0.9} />
      </Spin>
      <Spark on={animated} x={86} y={24} r={4} color="#fdf4ff" delay={0.4} seconds={2} />
      <Spark on={animated} x={13} y={70} r={3.4} color="#e0f2fe" delay={1.2} seconds={2.4} />
    </>
  );
}

/** 11 meses: supernova, com raios girando e ondas. */
function SupernovaRing({ u, animated }: FrameProps) {
  return (
    <>
      <defs>
        <Glow u={u} id="g" color="#f97316" opacity={0.8} />
        <linearGradient id={`${u}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde047" />
          <stop offset="1" stopColor="#ef4444" />
        </linearGradient>
      </defs>
      <Breathe on={animated} seconds={1.9}>
        <circle cx={C} cy={C} r="49.5" fill={`url(#${u}-g)`} />
      </Breathe>
      <Spin on={animated} seconds={12}>
        {Array.from({ length: 12 }, (_, i) => {
          const [x1, y1] = polar(43.6, i * 30);
          const [x2, y2] = polar(i % 2 === 0 ? 49.6 : 47, i * 30);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#fff3c4" strokeWidth={i % 2 === 0 ? 2 : 1.2} strokeLinecap="round" />;
        })}
      </Spin>
      <Ring r={43.4} color={`url(#${u}-r)`} w={2.8} />
      <Ripple on={animated} seconds={2.4} delay={0} r={42} color="#fdba74" />
      <Ripple on={animated} seconds={2.4} delay={1.2} r={42} color="#fde047" />
      <Spark on={animated} x={C + 31} y={C - 31} r={4.6} color="#fffbe6" seconds={1.5} />
      <Spark on={animated} x={C - 32} y={C + 32} r={3.8} color="#fde68a" delay={0.7} seconds={1.7} />
    </>
  );
}

/** 1 ano: Sirius — estrelas gêmeas orbitando um aro dourado e ciano. A mais elaborada. */
function SiriusTwins({ u, animated }: FrameProps) {
  return (
    <>
      <defs>
        <Glow u={u} id="gold" color="#fbbf24" opacity={0.65} />
        <Glow u={u} id="cyan" color="#22d3ee" opacity={0.55} />
        <linearGradient id={`${u}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="0.5" stopColor="#fff" />
          <stop offset="1" stopColor="#67e8f9" />
        </linearGradient>
      </defs>
      <Breathe on={animated} seconds={3.4}>
        <circle cx={C} cy={C} r="49.8" fill={`url(#${u}-gold)`} />
      </Breathe>
      <Breathe on={animated} seconds={4.6} delay={1.7}>
        <circle cx={C} cy={C} r="49.8" fill={`url(#${u}-cyan)`} />
      </Breathe>
      <Ring r={43.2} color={`url(#${u}-r)`} w={2.8} />
      <Ring r={47.4} color="#fef3c7" w={0.7} o={0.8} />
      <Spin on={animated} seconds={16}>
        <Ring r={45.3} color="#fcd34d" w={1.4} dash="12 7" cap="round" />
      </Spin>
      <Spin on={animated} seconds={11} reverse>
        <Ring r={45.3} color="#67e8f9" w={1} dash="3 11" cap="round" o={0.9} />
      </Spin>
      {/* As duas estrelas gêmeas (uma grande dourada, uma menor ciano) em lados opostos. */}
      <Spin on={animated} seconds={9}>
        <path d={sparkPath(C, C - 45.3, 6.6, 0.22)} fill="#fffbe6" />
        <circle cx={C} cy={C - 45.3} r="2" fill="#fbbf24" />
        <path d={sparkPath(C, C + 45.3, 4.4, 0.22)} fill="#cffafe" />
        <circle cx={C} cy={C + 45.3} r="1.4" fill="#22d3ee" />
      </Spin>
      <Spark on={animated} x={14} y={22} r={3.6} color="#fff7cc" delay={0.3} seconds={1.9} />
      <Spark on={animated} x={87} y={76} r={3.6} color="#cffafe" delay={1.1} seconds={2.1} />
      <Spark on={animated} x={88} y={26} r={2.6} color="#fff" delay={0.8} seconds={1.6} />
      <Spark on={animated} x={12} y={78} r={2.6} color="#fde68a" delay={1.5} seconds={1.8} />
    </>
  );
}

/** Conquista "Rádio Sirius": ondas de voz saindo do avatar e barrinhas de áudio em volta. */
function VoiceWaves({ animated }: FrameProps) {
  return (
    <>
      <Ring r={43.4} color="#22d3ee" w={2.2} />
      <Ripple on={animated} seconds={2.8} delay={0} r={42} color="#67e8f9" />
      <Ripple on={animated} seconds={2.8} delay={0.9} r={42} color="#67e8f9" />
      <Ripple on={animated} seconds={2.8} delay={1.8} r={42} color="#67e8f9" />
      {Array.from({ length: 24 }, (_, i) => {
        const h = 2.2 + ((i * 7) % 5) * 0.8;
        const [x1, y1] = polar(45.6, i * 15);
        const [x2, y2] = polar(45.6 + h, i * 15);
        return (
          <g key={i} {...fx(animated, "twinkle", 1.4 + (i % 4) * 0.3, { animationDelay: `-${(i * 0.17).toFixed(2)}s` })}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#a5f3fc" strokeWidth="1.4" strokeLinecap="round" />
          </g>
        );
      })}
    </>
  );
}

/** Conquista "Sinal Forte": luz de "no ar" e arcos de sinal. */
function OnAir({ animated }: FrameProps) {
  return (
    <>
      <Ring r={43.6} color="#f472b6" w={2.4} />
      <Spin on={animated} seconds={18}>
        <Ring r={46.4} color="#fbcfe8" w={1.1} dash="4 8" cap="round" o={0.9} />
      </Spin>
      {[-1, 1].map((side) => (
        <g key={side}>
          <Breathe on={animated} seconds={1.8} delay={side > 0 ? 0 : 0.9}>
            <path d={`M${C + side * 47} ${C - 9} A12 12 0 0 ${side > 0 ? 1 : 0} ${C + side * 47} ${C + 9}`} fill="none" stroke="#fda4af" strokeWidth="1.6" strokeLinecap="round" />
          </Breathe>
        </g>
      ))}
      <circle cx={C} cy="6" r="3.4" fill="#ef4444" {...fx(animated, "twinkle", 1.2)} />
      <circle cx={C} cy="6" r="5.6" fill="none" stroke="#fecaca" strokeWidth="0.8" strokeOpacity="0.8" />
    </>
  );
}

/** Conquista "Cronista Estelar": estrelinhas e balões flutuando em volta. */
function Chronicler({ animated }: FrameProps) {
  return (
    <>
      <Ring r={43.4} color="#5eead4" w={1.6} o={0.9} />
      <Spin on={animated} seconds={26}>
        {Array.from({ length: 6 }, (_, i) => {
          const [x, y] = polar(45.4, i * 60);
          return i % 2 === 0 ? (
            <Spark key={i} on={animated} x={x} y={y} r={4.6} color="#ccfbf1" delay={i * 0.4} seconds={2.4} />
          ) : (
            <g key={i}>
              <circle cx={x} cy={y} r="2.6" fill="#99f6e4" />
              <circle cx={x} cy={y} r="1.1" fill="#042f2e" />
            </g>
          );
        })}
      </Spin>
      <Spin on={animated} seconds={17} reverse>
        <Ring r={47.9} color="#2dd4bf" w={0.9} dash="1 6" cap="round" o={0.9} />
      </Spin>
    </>
  );
}

/** Conquista de temporada "Réveillon": mini fogos de artifício em volta do aro dourado. */
function NewYear({ u, animated }: FrameProps) {
  const bursts = [
    { deg: 25, c: "#fde047", d: 0 },
    { deg: 145, c: "#f472b6", d: 1.1 },
    { deg: 265, c: "#67e8f9", d: 2.2 },
  ];
  return (
    <>
      <defs>
        <linearGradient id={`${u}-r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fde68a" />
          <stop offset="1" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <Ring r={43.4} color={`url(#${u}-r)`} w={2.6} />
      {bursts.map((b) => {
        const [cx, cy] = polar(45.4, b.deg);
        return (
          <Breathe key={b.deg} on={animated} seconds={3.3} delay={b.d}>
            {Array.from({ length: 10 }, (_, i) => {
              const a = (i * Math.PI * 2) / 10;
              return <line key={i} x1={cx + Math.cos(a) * 1.4} y1={cy + Math.sin(a) * 1.4} x2={cx + Math.cos(a) * (i % 2 === 0 ? 6.4 : 4.4)} y2={cy + Math.sin(a) * (i % 2 === 0 ? 6.4 : 4.4)} stroke={b.c} strokeWidth="1.2" strokeLinecap="round" />;
            })}
            <circle cx={cx} cy={cy} r="1.2" fill="#fff" />
          </Breathe>
        );
      })}
      <Spark on={animated} x={C} y={4} r={3.4} color="#fffbe6" seconds={1.6} />
      <Spark on={animated} x={92} y={60} r={2.6} color="#fde68a" delay={0.6} seconds={1.9} />
      <Spark on={animated} x={8} y={38} r={2.6} color="#fbcfe8" delay={1.2} seconds={2.1} />
    </>
  );
}

export const FRAME_ART: Record<FrameId, ComponentType<FrameProps>> = {
  fw1: Silver,
  fm1: Moonlight,
  fm2: DashedOrbit,
  fm3: TwinOrbits,
  fm4: CometLoop,
  fm5: AuroraRing,
  fm6: StarPetals,
  fm7: ConstellationRing,
  fm8: PulseWaves,
  fm9: StarCrown,
  fm10: NebulaHalo,
  fm11: SupernovaRing,
  fm12: SiriusTwins,
  af_voz: VoiceWaves,
  af_live: OnAir,
  af_chat: Chronicler,
  af_reveillon: NewYear,
};
