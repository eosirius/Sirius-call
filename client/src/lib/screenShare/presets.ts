// Presets de qualidade do compartilhamento de tela.
//
// Tudo que influencia o peso da transmissão (resolução, FPS, bitrate, codec) fica aqui,
// em dados puros. Para ajustar a qualidade, mexa só neste arquivo.
//
// Regra de bolso: o custo de CPU e de rede cresce com resolução x FPS. Dobrar o FPS (30 -> 60)
// pede cerca de 1,6x o bitrate para manter a mesma nitidez, por isso os presets de 60 fps
// têm teto de bitrate maior. Eles usam "motion" + "maintain-framerate": se a máquina ou a rede
// não aguentarem, o que cai é a nitidez, não a fluidez.

export type ScreenShareContentHint = "motion" | "detail";
export type ScreenShareDegradation = "maintain-framerate" | "maintain-resolution" | "balanced";
export type ScreenShareCodec = "vp8" | "h264" | "vp9";

export interface ScreenSharePreset {
  id: string;
  label: string;
  width: number;
  height: number;
  frameRate: number;
  /** Teto de bitrate do vídeo, em bits por segundo. */
  maxBitrate: number;
  /** "motion" prioriza fluidez (jogos, vídeo). "detail" prioriza nitidez (texto, slides). */
  contentHint: ScreenShareContentHint;
  /** O que sacrificar primeiro quando a rede ou a máquina não aguentam. */
  degradation: ScreenShareDegradation;
  /** Codec padrão do preset. O usuário pode trocar pelo menu de qualidade. */
  codec: ScreenShareCodec;
}

export const SCREEN_SHARE_PRESETS = {
  /** Para máquinas fracas ou internet lenta. */
  eco: {
    id: "eco",
    label: "Econômico (480p, 15 fps)",
    width: 854,
    height: 480,
    frameRate: 15,
    maxBitrate: 600_000,
    contentHint: "detail",
    degradation: "maintain-resolution",
    codec: "vp8",
  },
  /** Slides, código e conversa: pouco FPS, bem leve. */
  light: {
    id: "light",
    label: "Leve (720p, 15 fps)",
    width: 1280,
    height: 720,
    frameRate: 15,
    maxBitrate: 1_200_000,
    contentHint: "detail",
    degradation: "maintain-resolution",
    codec: "vp8",
  },
  /** Bom para jogos casuais e vídeos, mas pesa mais. */
  balanced: {
    id: "balanced",
    label: "Equilibrado (720p, 30 fps)",
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrate: 2_500_000,
    contentHint: "motion",
    degradation: "maintain-framerate",
    codec: "vp8",
  },
  /** Mais nítido, para quem tem máquina e internet folgadas. */
  high: {
    id: "high",
    label: "Alta (1080p, 30 fps)",
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrate: 5_000_000,
    contentHint: "motion",
    degradation: "maintain-framerate",
    codec: "vp8",
  },
  /** Jogos e movimento rápido, mirando 60 quadros por segundo. Prefira H.264 (usa a placa de vídeo). */
  smooth: {
    id: "smooth",
    label: "Fluida (720p, 60 fps)",
    width: 1280,
    height: 720,
    frameRate: 60,
    maxBitrate: 4_500_000,
    contentHint: "motion",
    degradation: "maintain-framerate",
    codec: "h264",
  },
  /** O mais pesado: 1080p a 60 fps. Só para máquina e internet (upload) folgadas. */
  ultra: {
    id: "ultra",
    label: "Ultra (1080p, 60 fps)",
    width: 1920,
    height: 1080,
    frameRate: 60,
    maxBitrate: 8_000_000,
    contentHint: "motion",
    degradation: "maintain-framerate",
    codec: "h264",
  },
} as const satisfies Record<string, ScreenSharePreset>;

export type ScreenSharePresetId = keyof typeof SCREEN_SHARE_PRESETS;

/** Ordem em que os presets aparecem no menu: do mais leve ao mais pesado. */
export const SCREEN_SHARE_PRESET_IDS = Object.keys(SCREEN_SHARE_PRESETS) as ScreenSharePresetId[];

export const DEFAULT_SCREEN_SHARE_PRESET_ID: ScreenSharePresetId = "light";
export const DEFAULT_SCREEN_SHARE_PRESET: ScreenSharePreset = SCREEN_SHARE_PRESETS[DEFAULT_SCREEN_SHARE_PRESET_ID];

/** Codecs que o usuário pode escolher no menu. */
export const SELECTABLE_CODECS: { id: ScreenShareCodec; label: string; description: string }[] = [
  { id: "vp8", label: "VP8", description: "Funciona em todo navegador. Usa a CPU." },
  { id: "h264", label: "H.264", description: "Pode usar a placa de vídeo e pesar menos na CPU." },
];
