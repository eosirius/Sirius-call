// Conquistas: metas de uso e itens de temporada que entregam banners, molduras e selos.
//
// - O uso é medido pelo SERVIDOR (profile/activity.ts), nunca pelo navegador: tempo em chamada com mais gente,
//   tempo transmitindo, tempo assistindo, mensagens e dias ativos. Conta só do que aconteceu depois do recurso entrar no ar.
// - Conquista de temporada tem prazo (`window`): só dá para ganhar enquanto estiver aberta. Depois de ganha, vale para sempre.
// - Conquista de evento (`metric: "event"`) é ganha por estar numa chamada (com mais gente) durante a janela.
// A arte e os textos dos itens ficam no client; aqui ficam as regras. Para criar uma temporada nova, basta
// acrescentar uma linha em ACHIEVEMENTS (e a arte dos itens no client).

import type { UserRecord, UserStats } from "../storage/types.js";
import { isBannerId } from "./banners.js";
import { isBadgeId } from "./badges.js";
import { isFrameId } from "./frames.js";
import { awardSoundRewards, isSoundRewardId, soundUnlockPayload } from "./soundRewards.js";

export type Metric = "callSeconds" | "streamSeconds" | "watchSeconds" | "messages" | "activeDays" | "event";
export type RewardType = "banner" | "frame" | "badge" | "sound";

export interface Reward {
  type: RewardType;
  id: string;
}

export interface AchievementDef {
  id: string;
  name: string;
  /** O requisito, em uma frase. */
  description: string;
  group: "uso" | "temporada";
  metric: Metric;
  /** Quanto falta alcançar (segundos, mensagens ou dias; 1 nos eventos). */
  target: number;
  /** Prazo: só dá para ganhar entre `from` e `until` (milissegundos). Sem isto, a conquista é permanente. */
  window?: { from: number; until: number };
  rewards: Reward[];
}

const H = 3600;
/** Horário de Brasília (UTC-3, sem horário de verão). Mês de 1 a 12. */
function brt(year: number, month: number, day: number, hour = 0, minute = 0): number {
  return Date.UTC(year, month - 1, day, hour + 3, minute);
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  {
    id: "voz-1h",
    name: "Primeira Conversa",
    description: "Passe 1 hora em chamadas com mais gente.",
    group: "uso",
    metric: "callSeconds",
    target: 1 * H,
    rewards: [{ type: "badge", id: "bg_voz" }],
  },
  {
    id: "voz-10h",
    name: "Papo de Constelação",
    description: "Passe 10 horas em chamadas com mais gente.",
    group: "uso",
    metric: "callSeconds",
    target: 10 * H,
    rewards: [{ type: "banner", id: "ab_voz" }],
  },
  {
    id: "voz-50h",
    name: "Rádio Sirius",
    description: "Passe 50 horas em chamadas com mais gente.",
    group: "uso",
    metric: "callSeconds",
    target: 50 * H,
    rewards: [{ type: "frame", id: "af_voz" }],
  },
  {
    id: "live-10min",
    name: "No Ar",
    description: "Transmita sua tela por 10 minutos numa chamada com mais gente.",
    group: "uso",
    metric: "streamSeconds",
    target: 10 * 60,
    rewards: [{ type: "badge", id: "bg_live" }],
  },
  {
    id: "live-5h",
    name: "Sinal Forte",
    description: "Transmita sua tela por 5 horas no total.",
    group: "uso",
    metric: "streamSeconds",
    target: 5 * H,
    rewards: [
      { type: "banner", id: "ab_live" },
      { type: "frame", id: "af_live" },
    ],
  },
  {
    id: "watch-5h",
    name: "Plateia",
    description: "Assista a transmissões de outras pessoas por 5 horas no total.",
    group: "uso",
    metric: "watchSeconds",
    target: 5 * H,
    rewards: [{ type: "badge", id: "bg_watch" }],
  },
  {
    id: "chat-100",
    name: "Tagarela",
    description: "Envie 100 mensagens no chat.",
    group: "uso",
    metric: "messages",
    target: 100,
    rewards: [{ type: "badge", id: "bg_chat" }],
  },
  {
    id: "chat-1000",
    name: "Cronista Estelar",
    description: "Envie 1.000 mensagens no chat.",
    group: "uso",
    metric: "messages",
    target: 1000,
    rewards: [{ type: "frame", id: "af_chat" }],
  },
  {
    id: "dias-7",
    name: "Presença",
    description: "Use o app em 7 dias diferentes.",
    group: "uso",
    metric: "activeDays",
    target: 7,
    rewards: [{ type: "badge", id: "bg_dias" }],
  },
  {
    id: "dias-30",
    name: "Constância",
    description: "Use o app em 30 dias diferentes.",
    group: "uso",
    metric: "activeDays",
    target: 30,
    rewards: [{ type: "banner", id: "ab_dias" }],
  },
  {
    id: "pioneiro-2026",
    name: "Pioneiros 2026",
    description: "Alcance 3 horas em chamadas com mais gente até o fim de 2026.",
    group: "temporada",
    metric: "callSeconds",
    target: 3 * H,
    window: { from: brt(2026, 12, 10), until: brt(2027, 1, 1) },
    rewards: [{ type: "badge", id: "bg_pioneiro" }],
  },
  {
    id: "reveillon-2026",
    name: "Réveillon 2026",
    description: "Esteja numa chamada com mais gente entre 23:30 de 31/12 e 00:30 de 01/01 (horário de Brasília).",
    group: "temporada",
    metric: "event",
    target: 1,
    window: { from: brt(2026, 12, 31, 23, 30), until: brt(2027, 1, 1, 0, 30) },
    rewards: [
      { type: "banner", id: "ab_reveillon" },
      { type: "frame", id: "af_reveillon" },
    ],
  },
];

const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

export function emptyStats(): UserStats {
  return { callSeconds: 0, streamSeconds: 0, watchSeconds: 0, messages: 0, activeDays: 0, lastDay: "" };
}

/** Confere (na inicialização e nos testes) que toda recompensa aponta para um item que existe. */
export function validateCatalog(defs: readonly AchievementDef[] = ACHIEVEMENTS): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const def of defs) {
    if (seen.has(def.id)) problems.push(`id repetido: ${def.id}`);
    seen.add(def.id);
    if (def.target <= 0) problems.push(`${def.id}: meta inválida`);
    if (def.window && def.window.until <= def.window.from) problems.push(`${def.id}: janela inválida`);
    if (def.metric === "event" && !def.window) problems.push(`${def.id}: evento precisa de janela`);
    for (const r of def.rewards) {
      const ok = r.type === "banner" ? isBannerId(r.id) : r.type === "frame" ? isFrameId(r.id) : r.type === "badge" ? isBadgeId(r.id) : isSoundRewardId(r.id);
      if (!ok) problems.push(`${def.id}: recompensa inexistente ${r.type}:${r.id}`);
    }
  }
  return problems;
}

/** Os itens que a conta ganhou por conquista, no formato "tipo:id" (ex.: "banner:ab_voz"). */
export function earnedRewards(user: Pick<UserRecord, "achievements"> | undefined | null): Set<string> {
  const out = new Set<string>();
  for (const id of Object.keys(user?.achievements ?? {})) {
    const def = BY_ID.get(id);
    if (!def) continue;
    for (const r of def.rewards) out.add(`${r.type}:${r.id}`);
  }
  return out;
}

export function currentValue(def: AchievementDef, stats: UserStats | undefined, unlocked: boolean): number {
  if (def.metric === "event") return unlocked ? 1 : 0;
  return stats?.[def.metric] ?? 0;
}

export function inWindow(def: AchievementDef, now: number): boolean {
  return !def.window || (now >= def.window.from && now < def.window.until);
}

/** Guarda as conquistas recém-ganhas como "não vistas" (o selo Novo da Coleção). Sem repetir id. */
function markUnseen(user: UserRecord, ids: readonly string[]): void {
  if (ids.length === 0) return;
  const unseen = new Set(user.achievementsUnseen ?? []);
  for (const id of ids) unseen.add(id);
  user.achievementsUnseen = [...unseen];
}

/**
 * Marca como ganhas as conquistas de uso cuja meta foi alcançada (e cuja janela, se houver, está aberta).
 * Muda o `user` recebido e devolve os ids novos. Quem chama já está dentro de um `db.update`.
 */
export function awardEarned(user: UserRecord, now: number): string[] {
  const won: string[] = [];
  for (const def of ACHIEVEMENTS) {
    if (def.metric === "event" || user.achievements?.[def.id] !== undefined) continue;
    if (!inWindow(def, now)) continue;
    if (currentValue(def, user.stats, false) >= def.target) {
      user.achievements = { ...(user.achievements ?? {}), [def.id]: now };
      won.push(def.id);
    }
  }
  markUnseen(user, won);
  // As conquistas dos sons do soundboard (soundRewards.ts) usam os mesmos números de uso; o aviso sai igual, mas elas não
  // entram no "Novo" da Coleção (que só lista as conquistas deste catálogo).
  return [...won, ...awardSoundRewards(user, now)];
}

/** Ganha as conquistas de evento cuja janela está aberta agora (a pessoa está numa chamada com mais gente). */
export function awardEvents(user: UserRecord, now: number): string[] {
  const won: string[] = [];
  for (const def of ACHIEVEMENTS) {
    if (def.metric !== "event" || user.achievements?.[def.id] !== undefined) continue;
    if (!inWindow(def, now)) continue;
    user.achievements = { ...(user.achievements ?? {}), [def.id]: now };
    won.push(def.id);
  }
  markUnseen(user, won);
  return won;
}

/** O que o evento `achievement_unlocked` leva (e o que o toast mostra): só dados do catálogo, nada da conta. */
export interface UnlockPayload {
  achievementId: string;
  name: string;
  description: string;
  rewards: Reward[];
}

export function unlockPayload(id: string): UnlockPayload | null {
  const def = BY_ID.get(id);
  return def ? { achievementId: def.id, name: def.name, description: def.description, rewards: def.rewards } : soundUnlockPayload(id);
}

/** Ids que ainda existem no catálogo (conquista removida some do "Novo"). */
export function knownAchievementIds(ids: readonly string[] | undefined): string[] {
  return (ids ?? []).filter((id) => BY_ID.has(id));
}

export type AchievementStatus = "done" | "active" | "upcoming" | "expired";

export interface AchievementState {
  id: string;
  name: string;
  description: string;
  group: "uso" | "temporada";
  metric: Metric;
  target: number;
  /** Quanto já foi feito (limitado à meta). */
  progress: number;
  unlocked: boolean;
  unlockedAt: number | null;
  status: AchievementStatus;
  /** Prazo (milissegundos), quando houver. */
  from: number | null;
  until: number | null;
  rewards: Reward[];
}

export function achievementStatus(def: AchievementDef, unlocked: boolean, now: number): AchievementStatus {
  if (unlocked) return "done";
  if (def.window && now < def.window.from) return "upcoming";
  if (def.window && now >= def.window.until) return "expired";
  return "active";
}

export function achievementOverview(user: UserRecord, now: number): AchievementState[] {
  return ACHIEVEMENTS.map((def) => {
    const unlockedAt = user.achievements?.[def.id] ?? null;
    const unlocked = unlockedAt !== null;
    return {
      id: def.id,
      name: def.name,
      description: def.description,
      group: def.group,
      metric: def.metric,
      target: def.target,
      progress: Math.min(def.target, currentValue(def, user.stats, unlocked)),
      unlocked,
      unlockedAt,
      status: achievementStatus(def, unlocked, now),
      from: def.window?.from ?? null,
      until: def.window?.until ?? null,
      rewards: def.rewards,
    };
  });
}

/** Os selos que a conta pode usar (ganhos por conquista). */
export function earnedBadges(user: UserRecord | undefined | null): Set<string> {
  const out = new Set<string>();
  for (const key of earnedRewards(user)) if (key.startsWith("badge:")) out.add(key.slice(6));
  return out;
}
