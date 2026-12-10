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
  | "streamLeave";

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
  /** "soft" tem menos brilho (graves e ensurdecer); "glass" é o timbre cristalino padrão. */
  timbre?: "glass" | "soft";
}

/** Um "varrido" de frequência (subindo ou descendo), usado no compartilhamento de tela. */
export interface SweepStep {
  kind: "sweep";
  from: number;
  to: number;
  at: number;
  duration: number;
  gain: number;
}

export type SoundStep = NoteStep | SweepStep;

function notes(
  freqs: number[],
  { gap, decay, gain, timbre }: { gap: number; decay: number; gain: number; timbre?: "glass" | "soft" }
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
};
