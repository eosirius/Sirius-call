/**
 * Receitas dos efeitos sonoros. Nada de arquivos de áudio: cada som é uma sequência de notas
 * "de cristal" (sino suave) sintetizadas na hora pelo Web Audio, então não pesa no download.
 *
 * Notas em Hz, numa escala pentatônica de Mi maior (nunca soa "errado" junto da voz).
 */

export type SoundName =
  | "selfJoin"
  | "selfLeave"
  | "peerJoin"
  | "peerLeave"
  | "micMute"
  | "micUnmute"
  | "deafen"
  | "undeafen"
  | "shareStart"
  | "shareStop"
  | "streamJoin"
  | "streamLeave"
  | "notify"
  | "hand"
  | "ring"
  | "dial"
  | "achievementUnlocked";

const B4 = 493.88;
const E4 = 329.63;
const E5 = 659.25;
const F5S = 739.99;
const A5 = 880;
const B5 = 987.77;
const E6 = 1318.51;
const A4 = 440;

/** Uma nota de sino. `at` e `decay` em segundos; `gain` de 0 a 1. */
export interface NoteStep {
  kind: "note";
  freq: number;
  at: number;
  decay: number;
  gain: number;
  /** "soft" tem menos brilho (graves e ensurdecer); "glass" é o timbre cristalino padrão; "deep" é redondo, com corpo nos graves. */
  timbre?: "glass" | "soft" | "deep" | "retro";
  /** Sem eco (o perfil suave toca "seco", sem a cauda de cristal). */
  dry?: boolean;
}

/** Um "varrido" de frequência (subindo ou descendo), usado no compartilhamento de tela. */
export interface SweepStep {
  kind: "sweep";
  from: number;
  to: number;
  at: number;
  duration: number;
  gain: number;
  /** Onda do varrido: "square" é o "bip" de videogame antigo (pacote Retrô). O padrão é senoide. */
  wave?: "sine" | "square";
}

export type SoundStep = NoteStep | SweepStep;

function notes(
  freqs: number[],
  { gap, decay, gain, timbre }: { gap: number; decay: number; gain: number; timbre?: "glass" | "soft" | "deep" | "retro" }
): SoundStep[] {
  return freqs.map((freq, i) => ({ kind: "note", freq, at: i * gap, decay, gain, timbre }));
}

export const SOUNDS: Record<SoundName, SoundStep[]> = {
  // Você entra: arpejo que sobe e brilha
  selfJoin: notes([E5, B5, E6], { gap: 0.09, decay: 0.9, gain: 0.5 }),
  // Você sai: o mesmo desenho, mas descendo e se apagando devagar
  selfLeave: notes([B5, F5S, E5], { gap: 0.11, decay: 1.0, gain: 0.45 }),
  // Outra pessoa entra / sai: duas notas, mais baixinhas
  peerJoin: notes([B5, E6], { gap: 0.08, decay: 0.5, gain: 0.26 }),
  peerLeave: notes([E6, A5], { gap: 0.08, decay: 0.5, gain: 0.24 }),
  // Microfone: "toc" curto, para baixo = mutou, para cima = desmutou
  micMute: notes([A5, E5], { gap: 0.07, decay: 0.28, gain: 0.4 }),
  micUnmute: notes([E5, A5], { gap: 0.07, decay: 0.28, gain: 0.4 }),
  // Ensurdecer: três notas mais graves e macias (diferente do mutar)
  deafen: notes([E5, B4, E4], { gap: 0.08, decay: 0.45, gain: 0.5, timbre: "soft" }),
  undeafen: notes([E4, B4, E5], { gap: 0.08, decay: 0.45, gain: 0.5, timbre: "soft" }),
  // Compartilhar tela: varrido + sino no fim (sobe ao iniciar, desce ao encerrar)
  shareStart: [
    { kind: "sweep", from: 520, to: 1560, at: 0, duration: 0.22, gain: 0.18 },
    { kind: "note", freq: E6, at: 0.2, decay: 0.7, gain: 0.42 },
  ],
  shareStop: [
    { kind: "sweep", from: 1560, to: 520, at: 0, duration: 0.22, gain: 0.18 },
    { kind: "note", freq: A4, at: 0.2, decay: 0.6, gain: 0.4, timbre: "soft" },
  ],
  // Assistir / sair da transmissão de alguém: bem mais curtos e baixinhos que os de compartilhar a própria tela.
  streamJoin: [
    { kind: "sweep", from: 700, to: 1250, at: 0, duration: 0.1, gain: 0.1 },
    { kind: "note", freq: A5, at: 0.09, decay: 0.32, gain: 0.24 },
  ],
  streamLeave: [
    { kind: "sweep", from: 1250, to: 700, at: 0, duration: 0.1, gain: 0.1 },
    { kind: "note", freq: E5, at: 0.09, decay: 0.3, gain: 0.22, timbre: "soft" },
  ],
  // Notificação (mensagem nova, pedido): duas notas bem baixinhas, quase um sussurro
  notify: notes([B5, E6], { gap: 0.1, decay: 0.34, gain: 0.1 }),
  // Alguém levantou a mão na chamada: duas notas curtinhas e macias, bem baixinhas
  hand: notes([E5, A5], { gap: 0.12, decay: 0.3, gain: 0.12, timbre: "soft" }),
  // Ligação recebida (repete a cada ~3 s enquanto toca): quatro notas alegres porém curtas
  ring: notes([E5, B5, E5, B5], { gap: 0.16, decay: 0.45, gain: 0.34 }),
  // Chamando (do lado de quem ligou): duas notas calmas
  dial: notes([A5, A5], { gap: 0.34, decay: 0.5, gain: 0.2, timbre: "soft" }),
  // Conquista desbloqueada: arpejo que sobe e termina numa nota longa e brilhante (um "tchan" de cristal)
  achievementUnlocked: [
    { kind: "note", freq: E5, at: 0, decay: 0.5, gain: 0.36 },
    { kind: "note", freq: A5, at: 0.1, decay: 0.5, gain: 0.38 },
    { kind: "note", freq: B5, at: 0.2, decay: 0.55, gain: 0.4 },
    { kind: "note", freq: E6, at: 0.32, decay: 1.4, gain: 0.5 },
    { kind: "note", freq: E5, at: 0.32, decay: 1.2, gain: 0.22, timbre: "soft" },
  ],
};

/**
 * Os pacotes de som. "default" é o Espacial (sinos de cristal), "soft" o Suave, "deep" o Grave, "retro" os bips de videogame
 * antigo, "minimal" só um toquinho curto por evento e "none" silencia tudo (efeitos e notificação).
 */
export type SoundProfileId = "default" | "soft" | "deep" | "retro" | "minimal" | "none";

/** Sons que, no perfil suave, perdem notas do meio (ficam só começo e fim). */
function trimMiddle(steps: SoundStep[]): SoundStep[] {
  const noteIdx = steps.map((s, i) => (s.kind === "note" ? i : -1)).filter((i) => i >= 0);
  if (noteIdx.length <= 2) return steps;
  const keep = new Set([noteIdx[0], noteIdx[noteIdx.length - 1]]);
  return steps.filter((s, i) => s.kind !== "note" || keep.has(i));
}

const cache = new Map<string, SoundStep[]>();

/**
 * As notas de um som já no estilo escolhido.
 * - default: como está no catálogo;
 * - soft ("suave e discreto"): metade do volume ou menos, notas curtas, timbre macio, sem eco e sem as notas do meio;
 * - deep ("grave"): duas oitavas abaixo (varridos três vezes mais graves), timbre redondo e um pouco mais de volume para os
 *   graves aparecerem em caixas pequenas.
 */
export function stepsFor(name: SoundName, profile: SoundProfileId): SoundStep[] {
  const base = SOUNDS[name];
  if (profile === "default") return base;
  const key = `${name}:${profile}`;
  const hit = cache.get(key);
  if (hit) return hit;

  let out: SoundStep[];
  if (profile === "none") {
    out = [];
  } else if (profile === "retro") {
    // Bips de 8 bits: onda quadrada, secos (sem eco), curtos e mais rápidos; a quadrada é bem mais "alta" que a senoide, então o volume cai.
    out = base.map((step): SoundStep =>
      step.kind === "note"
        ? { ...step, at: step.at * 0.6, gain: Math.min(0.3, step.gain * 0.8), decay: Math.min(0.2, Math.max(0.08, step.decay * 0.3)), timbre: "retro", dry: true }
        : { ...step, at: step.at * 0.6, duration: step.duration * 0.7, gain: step.gain * 0.8, wave: "square" }
    );
  } else if (profile === "minimal") {
    // Só um toquinho: o primeiro e o último tom, grudados, curtíssimos, sem varridos e sem eco.
    out = trimMiddle(base)
      .filter((step) => step.kind === "note")
      .map((step, i): SoundStep => ({ ...(step as NoteStep), at: i * 0.055, gain: Math.min(0.4, (step as NoteStep).gain * 0.9), decay: 0.1, timbre: "soft", dry: true }));
  } else if (profile === "soft") {
    out = trimMiddle(base).map((step): SoundStep =>
      step.kind === "note"
        ? { ...step, gain: step.gain * 0.42, decay: Math.max(0.12, step.decay * 0.55), timbre: "soft", dry: true }
        : { ...step, gain: step.gain * 0.4, duration: step.duration * 0.8 }
    );
  } else {
    out = base.map((step): SoundStep =>
      step.kind === "note"
        ? { ...step, freq: Math.max(98, step.freq / 4), gain: Math.min(0.7, step.gain * 1.2), decay: step.decay * 1.15, timbre: "deep" }
        : { ...step, from: Math.max(110, step.from / 3), to: Math.max(110, step.to / 3), gain: Math.min(0.3, step.gain * 1.3) }
    );
  }
  cache.set(key, out);
  return out;
}
