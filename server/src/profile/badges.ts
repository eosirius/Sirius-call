// Os "selos": um título pequeno (ícone e nome) que aparece no cartão de perfil e no chat.
// Só abrem por conquista (profile/achievements.ts). A arte e os nomes ficam no client (client/src/lib/badges).

export const BADGE_IDS = ["bg_voz", "bg_live", "bg_watch", "bg_chat", "bg_dias", "bg_pioneiro"] as const;
export type BadgeId = (typeof BADGE_IDS)[number];

export function isBadgeId(value: unknown): value is BadgeId {
  return typeof value === "string" && (BADGE_IDS as readonly string[]).includes(value);
}
