// Os selos: título pequeno (ícone + nome) que aparece no cartão de perfil e no chat.
// Só abrem por conquista (server/src/profile/achievements.ts). Os ids espelham o servidor.

export const BADGE_IDS = ["bg_voz", "bg_live", "bg_watch", "bg_chat", "bg_dias", "bg_pioneiro"] as const;
export type BadgeId = (typeof BADGE_IDS)[number];

export interface BadgeInfo {
  id: BadgeId;
  /** O título mostrado ao lado do nome. */
  title: string;
  blurb: string;
  /** Cor do selo (texto e contorno). */
  color: string;
}

export const BADGES: readonly BadgeInfo[] = [
  { id: "bg_voz", title: "Voz da Tripulação", blurb: "Conquista: Primeira Conversa (1 h em chamada).", color: "#7dd3fc" },
  { id: "bg_live", title: "Transmissor", blurb: "Conquista: No Ar (10 min transmitindo).", color: "#f472b6" },
  { id: "bg_watch", title: "Espectador", blurb: "Conquista: Plateia (5 h assistindo).", color: "#a78bfa" },
  { id: "bg_chat", title: "Tagarela", blurb: "Conquista: Tagarela (100 mensagens).", color: "#5eead4" },
  { id: "bg_dias", title: "Presença", blurb: "Conquista: Presença (7 dias de uso).", color: "#fde047" },
  { id: "bg_pioneiro", title: "Pioneiro 2026", blurb: "Conquista de temporada: Pioneiros 2026.", color: "#fb923c" },
];

const BY_ID = new Map<string, BadgeInfo>(BADGES.map((b) => [b.id, b]));

export function parseBadge(value: unknown): BadgeId | null {
  return typeof value === "string" && BY_ID.has(value) ? (value as BadgeId) : null;
}

export function badgeInfo(id: BadgeId): BadgeInfo {
  return BY_ID.get(id)!;
}

/** O LiveKit entrega o selo de cada participante no "metadata" (JSON pequeno, só o servidor escreve). */
export function badgeFromMetadata(metadata: string | undefined | null): BadgeId | null {
  if (!metadata) return null;
  try {
    return parseBadge((JSON.parse(metadata) as { badge?: unknown } | null)?.badge);
  } catch {
    return null;
  }
}
