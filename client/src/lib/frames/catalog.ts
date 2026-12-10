// As molduras de avatar. As regras (quais ids existem e quando abrem) ficam no servidor
// (server/src/profile/frames.ts); aqui ficam os nomes e a descrição. A arte está em art.tsx.

export const FRAME_IDS = ["fw1", "fm1", "fm2", "fm3", "fm4", "fm5", "fm6", "fm7", "fm8", "fm9", "fm10", "fm11", "fm12"] as const;
/** Molduras que só se ganham por conquista (veja server/src/profile/achievements.ts). */
export const ACHIEVEMENT_FRAME_IDS = ["af_voz", "af_live", "af_chat", "af_reveillon"] as const;
export type FrameId = (typeof FRAME_IDS)[number] | (typeof ACHIEVEMENT_FRAME_IDS)[number];

export interface FrameInfo {
  id: FrameId;
  name: string;
  blurb: string;
  /** Dias de conta para abrir. Espelha o servidor. */
  requiredDays: number;
  /** Só a de 7 dias é estática. */
  animated: boolean;
  /** Rótulo curto do marco: "7 dias", "1 mês", "1 ano". */
  milestone: string;
}

function monthDays(n: number): number {
  return n >= 12 ? 365 : n * 30;
}

function month(n: number, name: string, blurb: string): FrameInfo {
  return {
    id: `fm${n}` as FrameId,
    name,
    blurb,
    requiredDays: monthDays(n),
    animated: true,
    milestone: n >= 12 ? "1 ano" : n === 1 ? "1 mês" : `${n} meses`,
  };
}

export const FRAMES: readonly FrameInfo[] = [
  { id: "fw1", name: "Aro de Prata", blurb: "O primeiro aro: simples e firme, em prata.", requiredDays: 7, animated: false, milestone: "7 dias" },
  month(1, "Luar", "Um brilho de lua que respira em volta do avatar."),
  month(2, "Órbita", "Um anel tracejado que gira devagar."),
  month(3, "Duas Órbitas", "Dois anéis girando em direções opostas, com uma estrela em cada."),
  month(4, "Cometa", "Um cometa que dá voltas sem parar."),
  month(5, "Aurora", "Um aro de aurora, do verde ao violeta."),
  month(6, "Pétalas de Estrela", "Oito estrelinhas piscando em volta."),
  month(7, "Constelação", "Estrelas ligadas por linhas, girando como um mapa do céu."),
  month(8, "Ondas Pulsantes", "Ondas de luz que saem do avatar."),
  month(9, "Coroa Estelar", "Raios dourados em coroa, pulsando."),
  month(10, "Nebulosa", "Nuvens de gás rosa e violeta em volta do aro."),
  month(11, "Supernova", "Uma explosão em brasa, com raios e ondas."),
  month(12, "Sirius", "A última: duas estrelas gêmeas orbitando um aro dourado e ciano."),
];

/** As molduras de conquista (não entram em FRAMES, que é só a linha do tempo de tempo de conta). */
export const ACHIEVEMENT_FRAMES: readonly FrameInfo[] = [
  { id: "af_voz", name: "Rádio Sirius", blurb: "Ondas de voz que saem do avatar. Conquista: Rádio Sirius.", requiredDays: 0, animated: true, milestone: "Conquista" },
  { id: "af_live", name: "Sinal Forte", blurb: "Um aro de transmissão com a luz de \"no ar\" piscando. Conquista: Sinal Forte.", requiredDays: 0, animated: true, milestone: "Conquista" },
  { id: "af_chat", name: "Cronista Estelar", blurb: "Letras de estrela que flutuam em volta. Conquista: Cronista Estelar.", requiredDays: 0, animated: true, milestone: "Conquista" },
  { id: "af_reveillon", name: "Réveillon", blurb: "Fagulhas de fogos de artifício. Conquista de temporada.", requiredDays: 0, animated: true, milestone: "Conquista" },
];

const BY_ID = new Map<string, FrameInfo>([...FRAMES, ...ACHIEVEMENT_FRAMES].map((f) => [f.id, f]));

export function parseFrame(value: unknown): FrameId | null {
  return typeof value === "string" && BY_ID.has(value) ? (value as FrameId) : null;
}

export function frameInfo(id: FrameId): FrameInfo {
  return BY_ID.get(id)!;
}

/** O LiveKit entrega a moldura de cada participante no "metadata" (JSON pequeno, só o servidor escreve). */
export function frameFromMetadata(metadata: string | undefined | null): FrameId | null {
  if (!metadata) return null;
  try {
    return parseFrame((JSON.parse(metadata) as { frame?: unknown } | null)?.frame);
  } catch {
    return null;
  }
}
