// O que é um "banner": a faixa de fundo do cartão de perfil. Como o avatar, é um texto curto (o id).
//
// Três grupos:
//   - presets: oito cenas de astronomia, livres para qualquer conta (estáticos);
//   - prêmios por tempo de conta: 3 e 7 dias (estáticos) e depois 1 mês, 2 meses... até 1 ano (animados; o de 1 ano é o último);
//   - foto própria: "u:<chave>", enviada pela pessoa (só quem a enviou pode usá-la).
// A arte vive no client (client/src/lib/banners); aqui ficam só as regras: quais ids existem e quando abrem.

import { isPhotoKey } from "./photoKey.js";

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Um "ano" de prêmio são 365 dias corridos (simples e previsível, sem ano bissexto). */
export const YEAR_DAYS = 365;
/** Um "mês" de prêmio são 30 dias; o 12º mês é o ano inteiro (365 dias), então o último prêmio abre com 1 ano. */
export const MONTH_DAYS = 30;

/** Dias de conta para abrir o prêmio do mês `month` (1 a 12). */
export function monthRequiredDays(month: number): number {
  return month >= 12 ? YEAR_DAYS : month * MONTH_DAYS;
}

export const PRESET_BANNER_IDS = [
  "andromeda",
  "carina",
  "orion",
  "sirius",
  "vega",
  "pleiades",
  "via-lactea",
  "halley",
] as const;

export interface RewardBanner {
  id: string;
  /** Quantos dias de conta são necessários. */
  requiredDays: number;
  /** Só os de meses (1 mês a 1 ano) têm animação. */
  animated: boolean;
}

/** Em ordem crescente: 3 e 7 dias, depois m1 a m12 (1 mês a 1 ano). */
export const REWARD_BANNERS: readonly RewardBanner[] = [
  { id: "d3", requiredDays: 3, animated: false },
  { id: "d7", requiredDays: 7, animated: false },
  ...Array.from({ length: 12 }, (_, i) => ({ id: `m${i + 1}`, requiredDays: monthRequiredDays(i + 1), animated: true })),
];

/**
 * Ids que existiram em versões anteriores e foram removidos (31 dias e 1 a 7 anos). Quem os tinha escolhido
 * ganha o prêmio mais próximo que ainda existe: nunca fica com um banner quebrado.
 */
const LEGACY_BANNER_IDS: Record<string, string> = {
  d31: "m1",
  y1: "m12",
  y2: "m12",
  y3: "m12",
  y4: "m12",
  y5: "m12",
  y6: "m12",
  y7: "m12",
};

/** Banners que só se ganham por conquista (profile/achievements.ts), não pelo tempo de conta. Todos animados. */
export const ACHIEVEMENT_BANNER_IDS = ["ab_voz", "ab_live", "ab_dias", "ab_reveillon"] as const;

export type BannerKind = "preset" | "reward" | "achievement";

export interface BannerState {
  id: string;
  kind: BannerKind;
  requiredDays: number;
  unlocked: boolean;
  /** Quantos dias faltam (0 se já abriu). */
  daysLeft: number;
  animated: boolean;
}

export interface BannerOverview {
  /** Banner escolhido agora (ou null). */
  banner: string | null;
  /** Chave da foto própria já enviada (ou null), mesmo que outro banner esteja escolhido. */
  photoKey: string | null;
  /** Há quantos dias a conta existe. */
  ageDays: number;
  items: BannerState[];
  /** O próximo prêmio a abrir (null depois do de 1 ano). */
  next: BannerState | null;
}

const REWARD_BY_ID = new Map(REWARD_BANNERS.map((b) => [b.id, b]));

export function isPresetBanner(value: unknown): boolean {
  return typeof value === "string" && (PRESET_BANNER_IDS as readonly string[]).includes(value);
}

export function isRewardBanner(value: unknown): boolean {
  return typeof value === "string" && REWARD_BY_ID.has(value);
}

export function isAchievementBanner(value: unknown): boolean {
  return typeof value === "string" && (ACHIEVEMENT_BANNER_IDS as readonly string[]).includes(value);
}

/** "u:<chave>": a foto própria. */
export function isPhotoBanner(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("u:") && isPhotoKey(value.slice(2));
}

export function bannerPhotoId(key: string): string {
  return `u:${key}`;
}

export function isBannerId(value: unknown): value is string {
  return isPresetBanner(value) || isRewardBanner(value) || isAchievementBanner(value) || isPhotoBanner(value);
}

/** Converte ids de versões antigas para o equivalente atual. Qualquer outra coisa inválida vira null. */
export function migrateBannerId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const current = LEGACY_BANNER_IDS[value] ?? value;
  return isBannerId(current) ? current : null;
}

/** Dias inteiros desde a criação da conta (nunca negativo, mesmo se o relógio voltar). */
export function ageDays(createdAt: number, now: number): number {
  return Math.max(0, Math.floor((now - createdAt) / DAY_MS));
}

const NO_REWARDS: ReadonlySet<string> = new Set();

/**
 * Presets e foto não dependem de tempo (a foto exige ainda que seja da própria pessoa: quem chama confere).
 * Prêmios de tempo dependem da idade da conta; banners de conquista, de `earned` (itens ganhos, como "banner:ab_voz").
 */
export function isBannerUnlocked(id: string, age: number, earned: ReadonlySet<string> = NO_REWARDS): boolean {
  if (isPresetBanner(id) || isPhotoBanner(id)) return true;
  if (isAchievementBanner(id)) return earned.has(`banner:${id}`);
  const reward = REWARD_BY_ID.get(id);
  return !!reward && age >= reward.requiredDays;
}

function stateOf(id: string, kind: BannerKind, requiredDays: number, animated: boolean, age: number): BannerState {
  return { id, kind, requiredDays, animated, unlocked: age >= requiredDays, daysLeft: Math.max(0, requiredDays - age) };
}

/** Tudo o que a tela de perfil precisa: o que está escolhido, o que abriu e qual é o próximo marco. */
export function bannerOverview(
  banner: string | null,
  createdAt: number,
  now: number,
  photoKey: string | null = null,
  earned: ReadonlySet<string> = NO_REWARDS
): BannerOverview {
  const age = ageDays(createdAt, now);
  const items: BannerState[] = [
    ...PRESET_BANNER_IDS.map((id) => stateOf(id, "preset", 0, false, age)),
    ...REWARD_BANNERS.map((r) => stateOf(r.id, "reward", r.requiredDays, r.animated, age)),
    ...ACHIEVEMENT_BANNER_IDS.map((id) => ({
      id,
      kind: "achievement" as const,
      requiredDays: 0,
      animated: true,
      unlocked: earned.has(`banner:${id}`),
      daysLeft: 0,
    })),
  ];
  const next = items.find((i) => i.kind === "reward" && !i.unlocked) ?? null;
  return { banner, photoKey, ageDays: age, items, next };
}
