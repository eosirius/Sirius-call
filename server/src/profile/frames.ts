// "Molduras" de avatar: o aro desenhado em volta do avatar (na chamada, na tripulação, no chat e no cartão de perfil).
//
// Desbloqueadas pelo tempo de conta:
//   - fw1: 7 dias, uma moldura simples e estática;
//   - fm1 a fm12: 1 mês, 2 meses... até 1 ano, todas animadas e cada vez mais elaboradas (a de 1 ano é a última).
// A arte vive no client (client/src/lib/frames); aqui ficam só as regras.

import { ageDays, monthRequiredDays } from "./banners.js";

export interface FrameDef {
  id: string;
  requiredDays: number;
  /** Só a primeira (7 dias) é estática. */
  animated: boolean;
}

export const FRAMES: readonly FrameDef[] = [
  { id: "fw1", requiredDays: 7, animated: false },
  ...Array.from({ length: 12 }, (_, i) => ({ id: `fm${i + 1}`, requiredDays: monthRequiredDays(i + 1), animated: true })),
];

/** Molduras que só se ganham por conquista (profile/achievements.ts). Todas animadas. */
export const ACHIEVEMENT_FRAME_IDS = ["af_voz", "af_live", "af_chat", "af_reveillon"] as const;

const FRAME_BY_ID = new Map(FRAMES.map((f) => [f.id, f]));
const NO_REWARDS: ReadonlySet<string> = new Set();

export function isAchievementFrame(value: unknown): boolean {
  return typeof value === "string" && (ACHIEVEMENT_FRAME_IDS as readonly string[]).includes(value);
}

export function isFrameId(value: unknown): value is string {
  return typeof value === "string" && (FRAME_BY_ID.has(value) || isAchievementFrame(value));
}

/** `earned` são os itens ganhos por conquista (como "frame:af_voz"). */
export function isFrameUnlocked(id: string, age: number, earned: ReadonlySet<string> = NO_REWARDS): boolean {
  if (isAchievementFrame(id)) return earned.has(`frame:${id}`);
  const frame = FRAME_BY_ID.get(id);
  return !!frame && age >= frame.requiredDays;
}

export interface FrameState {
  id: string;
  /** "time" abre pelo tempo de conta; "achievement" por conquista. */
  kind: "time" | "achievement";
  requiredDays: number;
  animated: boolean;
  unlocked: boolean;
  /** Quantos dias faltam (0 se já abriu). */
  daysLeft: number;
}

export interface FrameOverview {
  /** Moldura em uso (ou null). */
  frame: string | null;
  ageDays: number;
  items: FrameState[];
  /** A próxima a abrir (null depois da de 1 ano). */
  next: FrameState | null;
}

export function frameOverview(frame: string | null, createdAt: number, now: number, earned: ReadonlySet<string> = NO_REWARDS): FrameOverview {
  const age = ageDays(createdAt, now);
  const time: FrameState[] = FRAMES.map((f) => ({
    id: f.id,
    kind: "time",
    requiredDays: f.requiredDays,
    animated: f.animated,
    unlocked: age >= f.requiredDays,
    daysLeft: Math.max(0, f.requiredDays - age),
  }));
  const byAchievement: FrameState[] = ACHIEVEMENT_FRAME_IDS.map((id) => ({
    id,
    kind: "achievement",
    requiredDays: 0,
    animated: true,
    unlocked: earned.has(`frame:${id}`),
    daysLeft: 0,
  }));
  return { frame, ageDays: age, items: [...time, ...byAchievement], next: time.find((i) => !i.unlocked) ?? null };
}
