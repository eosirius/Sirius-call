// Soundboard da chamada: sons curtos que qualquer pessoa toca para todo mundo na sala. Cada som tem o arquivo gravado
// opcional em client/public/soundboard/<id>.mp3 ou .ogg (até 5,2 s e 512 KB, lib/soundboard/files.ts) e, como reserva, uma receita
// de camadas (tons e ruído) sintetizada pelo Web Audio (lib/soundboard/engine.ts): sem o arquivo toca a receita.
// A lista de ids é a única que vale: quem manda e quem recebe só aceitam estes (lib/call/signals.ts).

/** Um tom: onda que vai de `from` a `to` Hz (varrido). */
export interface ToneLayer {
  kind: "tone";
  wave: "sine" | "square" | "sawtooth" | "triangle";
  from: number;
  to: number;
  at: number;
  dur: number;
  gain: number;
}

/** Um sopro de ruído filtrado (palmas, caixa, prato). `freqTo` faz o filtro varrer. */
export interface NoiseLayer {
  kind: "noise";
  filter: "lowpass" | "highpass" | "bandpass";
  freq: number;
  freqTo?: number;
  at: number;
  dur: number;
  gain: number;
}

export type Layer = ToneLayer | NoiseLayer;

export interface BoardSound {
  id: string;
  label: string;
  emoji: string;
  /** Receita sintetizada: serve de reserva quando o arquivo do som não existe. Vazia nos sons por conquista (só existem como arquivo). */
  layers: Layer[];
  /** Som por conquista: só quem ganhou a conquista dele pode soltar (a regra está em server/src/profile/soundRewards.ts). Ouvir é livre. */
  earned?: true;
}

const tone = (wave: ToneLayer["wave"], from: number, to: number, at: number, dur: number, gain: number): ToneLayer => ({ kind: "tone", wave, from, to, at, dur, gain });
const noise = (filter: NoiseLayer["filter"], freq: number, at: number, dur: number, gain: number, freqTo?: number): NoiseLayer => ({ kind: "noise", filter, freq, at, dur, gain, ...(freqTo ? { freqTo } : {}) });

/** Sequência fixa "pseudo-aleatória" (os aplausos soam iguais em todo aparelho e a lista não muda a cada chamada). */
function scatter(count: number, spread: number, seed: number): number[] {
  let x = seed;
  return Array.from({ length: count }, (_, i) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return (i / count) * spread + (x / 2147483648) * (spread / count);
  });
}

const APPLAUSE = scatter(46, 1.7, 7).map((at, i) => noise("bandpass", 1500 + (i % 5) * 380, at, 0.05, 0.16 + (i % 3) * 0.04));
const DRUMROLL = scatter(30, 1.3, 11).map((at, i) => noise("lowpass", 700, at, 0.06, 0.1 + (i / 30) * 0.16));

export const BOARD_SOUNDS: readonly BoardSound[] = [
  { id: "airhorn", label: "Buzina", emoji: "📯", layers: [tone("sawtooth", 466, 466, 0, 0.7, 0.16), tone("sawtooth", 470, 470, 0, 0.7, 0.14), tone("square", 233, 233, 0, 0.7, 0.1), tone("sawtooth", 466, 380, 0.7, 0.25, 0.12)] },
  { id: "applause", label: "Aplausos", emoji: "👏", layers: APPLAUSE },
  { id: "rimshot", label: "Ba-dum-tss", emoji: "🥁", layers: [tone("sine", 220, 110, 0, 0.12, 0.5), noise("bandpass", 1800, 0, 0.08, 0.3), tone("sine", 180, 90, 0.2, 0.12, 0.5), noise("bandpass", 1800, 0.2, 0.08, 0.3), noise("highpass", 6000, 0.45, 0.7, 0.3, 3000)] },
  { id: "trombone", label: "Trombone", emoji: "🎺", layers: [tone("sawtooth", 233, 233, 0, 0.4, 0.14), tone("sawtooth", 220, 220, 0.45, 0.4, 0.14), tone("sawtooth", 208, 208, 0.9, 0.4, 0.14), tone("sawtooth", 196, 160, 1.35, 1.0, 0.14)] },
  { id: "wow", label: "Uau", emoji: "😮", layers: [tone("sine", 300, 900, 0, 0.35, 0.3), tone("triangle", 900, 520, 0.35, 0.4, 0.28)] },
  { id: "ding", label: "Ding", emoji: "🔔", layers: [tone("sine", 1318, 1318, 0, 1.0, 0.3), tone("sine", 2637, 2637, 0, 0.5, 0.08), tone("sine", 3951, 3951, 0, 0.25, 0.04)] },
  { id: "laser", label: "Laser", emoji: "🔫", layers: [tone("square", 1900, 160, 0, 0.28, 0.14), tone("sawtooth", 1900, 160, 0, 0.28, 0.06)] },
  { id: "coin", label: "Moeda", emoji: "💰", layers: [tone("square", 988, 988, 0, 0.08, 0.12), tone("square", 1319, 1319, 0.08, 0.45, 0.12)] },
  { id: "drumroll", label: "Rufar", emoji: "⏳", layers: [...DRUMROLL, noise("highpass", 5000, 1.35, 0.8, 0.28, 2500), tone("sine", 120, 60, 1.35, 0.25, 0.5)] },
  { id: "crickets", label: "Grilos", emoji: "🦗", layers: [0, 0.16, 0.32, 0.9, 1.06, 1.22].map((at) => tone("square", 4300, 4200, at, 0.07, 0.035)) },
  { id: "error", label: "Erro", emoji: "❌", layers: [tone("square", 196, 196, 0, 0.22, 0.14), tone("square", 147, 147, 0.26, 0.4, 0.14)] },
  { id: "tada", label: "Tcharam", emoji: "🎉", layers: [tone("triangle", 523, 523, 0, 0.14, 0.26), tone("triangle", 659, 659, 0.14, 0.14, 0.26), tone("triangle", 784, 784, 0.28, 0.14, 0.26), tone("triangle", 1047, 1047, 0.42, 0.9, 0.3), tone("triangle", 784, 784, 0.42, 0.9, 0.18), noise("highpass", 7000, 0.42, 0.5, 0.06)] },
];

/** Sons que se ganham por conquista (arquivos em client/public/soundboard). Os ids espelham SOUND_REWARDS do servidor. */
const earned = (id: string, label: string, emoji: string): BoardSound => ({ id, label, emoji, layers: [], earned: true });

const EARNED_SOUNDS: readonly BoardSound[] = [
  earned("cr7bomdia", "CR7 bom dia", "☀️"),
  earned("faaah", "FAAAH", "😩"),
  earned("aichaves", "Ai, Chaves", "😭"),
  earned("craude", "Craude", "🎙️"),
  earned("traidor", "Maldito traidor", "😠"),
  earned("mentalista", "Mentalista", "🔮"),
  earned("romance", "Romance", "💘"),
  earned("enaldinho", "Enaldinho", "🏃"),
  earned("sixseven", "67", "🔢"),
  earned("lutador", "É lutador", "🥊"),
  earned("heehee", "Hee-hee", "🕺"),
  earned("samsung", "Alarme Samsung", "⏰"),
  earned("pou", "Pou", "🐣"),
  earned("jingobeu", "Jingo Beu", "🎄"),
  earned("grito", "Aaaaiii", "😱"),
  earned("corno", "Corno detectado", "🦌"),
  earned("anonovo", "Nem é ano novo", "🎆"),
  earned("ogro", "Ogro, não ciclope", "👹"),
  earned("aimeuuc", "Ai meu UC", "😖"),
  earned("batida", "Batida na porta", "🚪"),
  earned("fortin", "Fortin", "🎮"),
  earned("spiderman", "Homem-Aranha", "🕸️"),
  earned("spongefail", "Bob Esponja fail", "🧽"),
  earned("freio", "Largar o freio", "🛑"),
  earned("ilari", "Ilari ilari", "🤪"),
  earned("aura", "Aura", "✨"),
  earned("corinthians", "Vai Corinthians", "⚽"),
];

/** Os 12 sons básicos (livres) e os por conquista, nesta ordem. */
export const BASIC_SOUNDS: readonly BoardSound[] = BOARD_SOUNDS;
export const EARNED_SOUND_LIST: readonly BoardSound[] = EARNED_SOUNDS;
export const ALL_SOUNDS: readonly BoardSound[] = [...BOARD_SOUNDS, ...EARNED_SOUNDS];

export const BOARD_IDS: readonly string[] = ALL_SOUNDS.map((s) => s.id);
export const EARNED_IDS: readonly string[] = EARNED_SOUNDS.map((s) => s.id);

export function isBoardId(value: unknown): value is string {
  return typeof value === "string" && BOARD_IDS.includes(value);
}

export function boardSound(id: string): BoardSound | null {
  return ALL_SOUNDS.find((s) => s.id === id) ?? null;
}

/** Duração total de um som, em segundos (o fim da camada que termina por último). */
export function boardDuration(sound: BoardSound): number {
  return sound.layers.length === 0 ? 0 : Math.max(...sound.layers.map((l) => l.at + l.dur));
}

/** Teto de duração aceito: nenhum som passa disso (o teste confere). */
export const BOARD_MAX_SECONDS = 2.6;

/** Eu posso soltar este som? Os básicos são livres; os por conquista só se ela já foi ganha (`unlocked` = ids abertos). Id desconhecido: não. */
export function canUseSound(id: string, unlocked: ReadonlySet<string>): boolean {
  const sound = boardSound(id);
  if (!sound) return false;
  return sound.earned ? unlocked.has(id) : true;
}
