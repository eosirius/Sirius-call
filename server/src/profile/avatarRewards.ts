// Avatares de conquista: cada um só abre para quem ganhou a(s) conquista(s) listada(s) aqui.
//
// - O desbloqueio é CALCULADO a partir das conquistas que a conta já tem (`user.achievements`): não há nada extra para
//   gravar, e quem já tinha as conquistas antes deste recurso já recebe o avatar. Conquista, uma vez ganha, vale para sempre.
// - O servidor confere a posse na hora de salvar (routes/profile.ts) e também na leitura (profile.ts `getAvatar`).
// - A arte e os nomes ficam no client (client/src/lib/avatars/heroes.tsx). Para trocar a conquista de um avatar, mude
//   só a linha dele em AVATAR_REWARDS.

import type { UserRecord } from "../storage/types.js";
import { ACHIEVEMENTS } from "./achievements.js";
import { ACHIEVEMENT_AVATAR_IDS, type AchievementAvatarId } from "./avatars.js";

export interface AvatarReward {
  id: AchievementAvatarId;
  /** Conquistas necessárias (todas). */
  requires: readonly string[];
}

/** As conquistas de uso (as de temporada têm prazo e podem nunca mais abrir, então não entram no "todas"). */
const USO_IDS = ACHIEVEMENTS.filter((a) => a.group === "uso").map((a) => a.id);

export const AVATAR_REWARDS: readonly AvatarReward[] = [
  { id: "campeao", requires: ["voz-50h"] }, // Rádio Sirius: 50 h em chamadas
  { id: "lenda", requires: ["dias-30"] }, // Constância: 30 dias de uso
  { id: "mestre", requires: ["live-5h"] }, // Sinal Forte: 5 h transmitindo
  { id: "comandante", requires: ["voz-10h"] }, // Papo de Constelação: 10 h em chamadas
  { id: "sombra", requires: ["chat-100"] }, // Tagarela: 100 mensagens
  { id: "guardiao", requires: USO_IDS }, // todas as conquistas de uso
];

const BY_ID = new Map(AVATAR_REWARDS.map((r) => [r.id, r]));

/** Confere (na inicialização e nos testes) que todo avatar de conquista tem regra e que toda regra aponta para conquistas que existem. */
export function validateAvatarRewards(): string[] {
  const problems: string[] = [];
  const known = new Set(ACHIEVEMENTS.map((a) => a.id));
  for (const id of ACHIEVEMENT_AVATAR_IDS) if (!BY_ID.has(id)) problems.push(`avatar ${id}: sem regra de desbloqueio`);
  for (const r of AVATAR_REWARDS) {
    if (r.requires.length === 0) problems.push(`avatar ${r.id}: sem conquista exigida`);
    for (const a of r.requires) if (!known.has(a)) problems.push(`avatar ${r.id}: conquista inexistente ${a}`);
  }
  return problems;
}

/** A conta ganhou tudo o que o avatar exige? */
export function isAvatarUnlocked(id: AchievementAvatarId, user: Pick<UserRecord, "achievements"> | undefined | null): boolean {
  const rule = BY_ID.get(id);
  if (!rule || !user) return false;
  return rule.requires.every((a) => user.achievements?.[a] !== undefined);
}

/** Primeira conquista que ainda falta para o avatar (para a mensagem de recusa), ou null se já abriu. */
export function missingAchievement(id: AchievementAvatarId, user: Pick<UserRecord, "achievements"> | undefined | null): string | null {
  const rule = BY_ID.get(id);
  if (!rule) return null;
  const missing = rule.requires.find((a) => user?.achievements?.[a] === undefined);
  return missing ? (ACHIEVEMENTS.find((a) => a.id === missing)?.name ?? missing) : null;
}

export interface AvatarRewardState {
  id: AchievementAvatarId;
  unlocked: boolean;
  /** Conquistas exigidas (ids de achievements.ts). */
  requires: readonly string[];
}

/** O que a aba Conquistas do seletor precisa: cada avatar, se já abriu e quais conquistas ele pede. */
export function avatarRewardOverview(user: Pick<UserRecord, "achievements"> | undefined | null): AvatarRewardState[] {
  return AVATAR_REWARDS.map((r) => ({ id: r.id, unlocked: isAvatarUnlocked(r.id, user), requires: r.requires }));
}
