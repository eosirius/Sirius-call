// Sons do soundboard que se ganham por conquistas "bestas" (fáceis de conseguir): cada som abre quando a conta bate uma meta
// pequena de uso (mandar algumas mensagens, ficar alguns minutos em chamada, voltar em outro dia...).
//
// - Vive à parte de ACHIEVEMENTS (achievements.ts) de propósito: aquele catálogo alimenta banners, molduras, selos, avatares e
//   as figurinhas raras (uma por conquista); estas só abrem sons. As conquistas daqui usam os mesmos números de uso que o
//   servidor já mede (profile/activity.ts) e são gravadas no mesmo mapa `user.achievements` (ids com prefixo "s-").
// - O desbloqueio é gravado uma vez e vale para sempre, igual às outras conquistas. Quem já tinha o uso antes recebe na
//   próxima atividade (a checagem roda junto com `awardEarned`).
// - O soundboard não passa pelo servidor (os sons viajam pelo canal de dados do LiveKit), então esta trava é da interface:
//   o servidor diz quais sons a conta abriu (`GET /api/profile/sounds`) e o app só deixa tocar esses. Ouvir é livre.
// - Os ids dos sons e os arquivos (client/public/soundboard/<id>.mp3) espelham client/src/lib/soundboard/catalog.ts (`earned`).

import type { UserRecord } from "../storage/types.js";

export type SoundMetric = "callSeconds" | "streamSeconds" | "watchSeconds" | "messages" | "activeDays";

export interface SoundReward {
  /** O som (id do catálogo do client e nome do arquivo). */
  id: string;
  /** A conquista que o abre (prefixo "s-"; fica em `user.achievements`). */
  achievementId: string;
  name: string;
  /** O requisito, em uma frase. */
  description: string;
  metric: SoundMetric;
  /** Segundos, mensagens ou dias. */
  target: number;
}

const MIN = 60;

export const SOUND_REWARDS: readonly SoundReward[] = [
  // Mensagens no chat
  { id: "cr7bomdia", achievementId: "s-msg-1", name: "Bom dia!", description: "Envie sua 1ª mensagem no chat.", metric: "messages", target: 1 },
  { id: "faaah", achievementId: "s-msg-3", name: "Pegando o jeito", description: "Envie 3 mensagens no chat.", metric: "messages", target: 3 },
  { id: "aichaves", achievementId: "s-msg-5", name: "Só mais uma", description: "Envie 5 mensagens no chat.", metric: "messages", target: 5 },
  { id: "craude", achievementId: "s-msg-10", name: "Dedinho ligado", description: "Envie 10 mensagens no chat.", metric: "messages", target: 10 },
  { id: "traidor", achievementId: "s-msg-15", name: "Fofoca em dia", description: "Envie 15 mensagens no chat.", metric: "messages", target: 15 },
  { id: "mentalista", achievementId: "s-msg-20", name: "Lendo a mente", description: "Envie 20 mensagens no chat.", metric: "messages", target: 20 },
  { id: "romance", achievementId: "s-msg-30", name: "Papo de novela", description: "Envie 30 mensagens no chat.", metric: "messages", target: 30 },
  { id: "enaldinho", achievementId: "s-msg-40", name: "Não para de digitar", description: "Envie 40 mensagens no chat.", metric: "messages", target: 40 },
  // Tempo em chamada com mais gente
  { id: "sixseven", achievementId: "s-voz-1m", name: "Entrou na roda", description: "Passe 1 minuto numa chamada com mais gente.", metric: "callSeconds", target: 1 * MIN },
  { id: "lutador", achievementId: "s-voz-2m", name: "Aquecendo a voz", description: "Passe 2 minutos numa chamada com mais gente.", metric: "callSeconds", target: 2 * MIN },
  { id: "heehee", achievementId: "s-voz-5m", name: "Cinco minutinhos", description: "Passe 5 minutos numa chamada com mais gente.", metric: "callSeconds", target: 5 * MIN },
  { id: "samsung", achievementId: "s-voz-10m", name: "Já esquentou", description: "Passe 10 minutos numa chamada com mais gente.", metric: "callSeconds", target: 10 * MIN },
  { id: "pou", achievementId: "s-voz-15m", name: "Papo bom", description: "Passe 15 minutos numa chamada com mais gente.", metric: "callSeconds", target: 15 * MIN },
  { id: "jingobeu", achievementId: "s-voz-20m", name: "Não vai embora", description: "Passe 20 minutos numa chamada com mais gente.", metric: "callSeconds", target: 20 * MIN },
  { id: "grito", achievementId: "s-voz-30m", name: "Meia horinha", description: "Passe 30 minutos numa chamada com mais gente.", metric: "callSeconds", target: 30 * MIN },
  { id: "corno", achievementId: "s-voz-45m", name: "Quase uma hora", description: "Passe 45 minutos numa chamada com mais gente.", metric: "callSeconds", target: 45 * MIN },
  // Dias de uso
  { id: "anonovo", achievementId: "s-dia-1", name: "Chegou agora", description: "Use o app hoje (qualquer chamada ou mensagem).", metric: "activeDays", target: 1 },
  { id: "ogro", achievementId: "s-dia-2", name: "Voltou!", description: "Use o app em 2 dias diferentes.", metric: "activeDays", target: 2 },
  { id: "aimeuuc", achievementId: "s-dia-3", name: "Já é rotina", description: "Use o app em 3 dias diferentes.", metric: "activeDays", target: 3 },
  { id: "batida", achievementId: "s-dia-4", name: "Batendo ponto", description: "Use o app em 4 dias diferentes.", metric: "activeDays", target: 4 },
  { id: "fortin", achievementId: "s-dia-5", name: "Cinco dias", description: "Use o app em 5 dias diferentes.", metric: "activeDays", target: 5 },
  // Transmissão de tela
  { id: "spiderman", achievementId: "s-live-1m", name: "Ligou a tela", description: "Transmita sua tela por 1 minuto numa chamada com mais gente.", metric: "streamSeconds", target: 1 * MIN },
  { id: "spongefail", achievementId: "s-live-3m", name: "Três minutinhos no ar", description: "Transmita sua tela por 3 minutos numa chamada com mais gente.", metric: "streamSeconds", target: 3 * MIN },
  { id: "freio", achievementId: "s-live-5m", name: "Cinco no ar", description: "Transmita sua tela por 5 minutos numa chamada com mais gente.", metric: "streamSeconds", target: 5 * MIN },
  // Assistir transmissões
  { id: "ilari", achievementId: "s-watch-1m", name: "Espiou", description: "Assista à transmissão de alguém por 1 minuto.", metric: "watchSeconds", target: 1 * MIN },
  { id: "aura", achievementId: "s-watch-3m", name: "Pipoca na mão", description: "Assista a transmissões por 3 minutos no total.", metric: "watchSeconds", target: 3 * MIN },
  { id: "corinthians", achievementId: "s-watch-5m", name: "Sessão da tarde", description: "Assista a transmissões por 5 minutos no total.", metric: "watchSeconds", target: 5 * MIN },
];

const BY_SOUND = new Map(SOUND_REWARDS.map((r) => [r.id, r]));
const BY_ACHIEVEMENT = new Map(SOUND_REWARDS.map((r) => [r.achievementId, r]));

export const SOUND_REWARD_IDS: readonly string[] = SOUND_REWARDS.map((r) => r.id);

export function isSoundRewardId(value: unknown): value is string {
  return typeof value === "string" && BY_SOUND.has(value);
}

/** Confere (na inicialização e nos testes) que ids e conquistas não se repetem e que as metas são pequenas e válidas. */
export function validateSoundRewards(): string[] {
  const problems: string[] = [];
  const sounds = new Set<string>();
  const achievements = new Set<string>();
  for (const r of SOUND_REWARDS) {
    if (!/^[a-z0-9]{3,14}$/.test(r.id)) problems.push(`som ${r.id}: id inválido`);
    if (sounds.has(r.id)) problems.push(`som repetido: ${r.id}`);
    sounds.add(r.id);
    if (!r.achievementId.startsWith("s-")) problems.push(`${r.id}: a conquista tem de começar com "s-"`);
    if (achievements.has(r.achievementId)) problems.push(`conquista repetida: ${r.achievementId}`);
    achievements.add(r.achievementId);
    if (r.target <= 0) problems.push(`${r.id}: meta inválida`);
  }
  return problems;
}

function valueOf(user: Pick<UserRecord, "stats">, metric: SoundMetric): number {
  return user.stats?.[metric] ?? 0;
}

/** A conta já abriu o som? (A conquista dele está gravada.) */
export function isSoundUnlocked(id: string, user: Pick<UserRecord, "achievements"> | undefined | null): boolean {
  const rule = BY_SOUND.get(id);
  return Boolean(rule && user?.achievements?.[rule.achievementId] !== undefined);
}

/**
 * Grava as conquistas de som cuja meta foi batida e devolve os ids (das conquistas) novos. Muda o `user` recebido; quem chama
 * já está dentro de um `db.update`. Chamado por `awardEarned` (achievements.ts), junto com as outras conquistas de uso.
 */
export function awardSoundRewards(user: UserRecord, now: number): string[] {
  const won: string[] = [];
  for (const r of SOUND_REWARDS) {
    if (user.achievements?.[r.achievementId] !== undefined) continue;
    if (valueOf(user, r.metric) >= r.target) {
      user.achievements = { ...(user.achievements ?? {}), [r.achievementId]: now };
      won.push(r.achievementId);
    }
  }
  return won;
}

export interface SoundState {
  id: string;
  unlocked: boolean;
  unlockedAt: number | null;
  achievement: { id: string; name: string; description: string; metric: SoundMetric; target: number; progress: number };
}

/** Cada som, se já abriu e o que falta (para a bandeja da chamada e a aba Coleção). */
export function soundOverview(user: Pick<UserRecord, "achievements" | "stats"> | undefined | null): SoundState[] {
  return SOUND_REWARDS.map((r) => {
    const unlockedAt = user?.achievements?.[r.achievementId] ?? null;
    const unlocked = unlockedAt !== null;
    return {
      id: r.id,
      unlocked,
      unlockedAt,
      achievement: {
        id: r.achievementId,
        name: r.name,
        description: r.description,
        metric: r.metric,
        target: r.target,
        progress: unlocked ? r.target : Math.min(r.target, user ? valueOf(user, r.metric) : 0),
      },
    };
  });
}

/** O que o aviso `achievement_unlocked` leva para uma conquista de som (só dados do catálogo, nada da conta). */
export function soundUnlockPayload(achievementId: string): { achievementId: string; name: string; description: string; rewards: { type: "sound"; id: string }[] } | null {
  const r = BY_ACHIEVEMENT.get(achievementId);
  return r ? { achievementId: r.achievementId, name: r.name, description: r.description, rewards: [{ type: "sound", id: r.id }] } : null;
}

export function isSoundAchievementId(id: string): boolean {
  return BY_ACHIEVEMENT.has(id);
}

/** Quantas conquistas de som novas viram um aviso só (quem já tinha o uso antes recebe vários de uma vez, não uma chuva de avisos). */
export const SOUND_BATCH_FROM = 3;
/** No aviso agrupado, quantos sons aparecem como etiqueta (o resto aparece só na conta do texto). */
const SOUND_BATCH_SHOWN = 6;

/** Um aviso só para várias conquistas de som ganhas juntas. */
export function soundBatchPayload(achievementIds: readonly string[]): { achievementId: string; name: string; description: string; rewards: { type: "sound"; id: string }[] } | null {
  const rewards = achievementIds.flatMap((id) => {
    const r = BY_ACHIEVEMENT.get(id);
    return r ? [{ type: "sound" as const, id: r.id }] : [];
  });
  if (rewards.length === 0) return null;
  return {
    achievementId: "s-lote",
    name: "Sons liberados",
    description: `Você abriu ${rewards.length} sons novos para o soundboard da chamada.`,
    rewards: rewards.slice(0, SOUND_BATCH_SHOWN),
  };
}
