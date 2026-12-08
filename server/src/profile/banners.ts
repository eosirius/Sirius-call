// O que é um "banner": a faixa de fundo do cartão de perfil. Como o avatar, é um texto curto (o id).
//
// Dois grupos:
//   - presets: oito cenas de astronomia, livres para qualquer conta;
//   - prêmios: desbloqueados pelo tempo de conta (3, 7 e 31 dias; depois 1 a 7 anos).
// A arte vive no client (client/src/lib/banners); aqui ficam só as regras: quais ids existem e quando abrem.

export const DAY_MS = 24 * 60 * 60 * 1000;
/** Um "ano" de prêmio são 365 dias corridos (simples e previsível, sem ano bissexto). */
export const YEAR_DAYS = 365;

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
}

/** Em ordem crescente: 3, 7, 31 dias e depois 1 a 7 anos. */
export const REWARD_BANNERS: readonly RewardBanner[] = [
  { id: "d3", requiredDays: 3 },
  { id: "d7", requiredDays: 7 },
  { id: "d31", requiredDays: 31 },
  ...[1, 2, 3, 4, 5, 6, 7].map((years) => ({ id: `y${years}`, requiredDays: years * YEAR_DAYS })),
];

export type BannerKind = "preset" | "reward";

export interface BannerState {
  id: string;
  kind: BannerKind;
  requiredDays: number;
  unlocked: boolean;
  /** Quantos dias faltam (0 se já abriu). */
  daysLeft: number;
}

export interface BannerOverview {
  /** Banner escolhido agora (ou null). */
  banner: string | null;
  /** Há quantos dias a conta existe. */
  ageDays: number;
  items: BannerState[];
  /** O próximo prêmio a abrir (null depois do de 7 anos). */
  next: BannerState | null;
}

const REWARD_BY_ID = new Map(REWARD_BANNERS.map((b) => [b.id, b]));

export function isPresetBanner(value: unknown): boolean {
  return typeof value === "string" && (PRESET_BANNER_IDS as readonly string[]).includes(value);
}

export function isBannerId(value: unknown): value is string {
  return typeof value === "string" && (isPresetBanner(value) || REWARD_BY_ID.has(value));
}

/** Dias inteiros desde a criação da conta (nunca negativo, mesmo se o relógio voltar). */
export function ageDays(createdAt: number, now: number): number {
  return Math.max(0, Math.floor((now - createdAt) / DAY_MS));
}

export function isBannerUnlocked(id: string, age: number): boolean {
  if (isPresetBanner(id)) return true;
  const reward = REWARD_BY_ID.get(id);
  return !!reward && age >= reward.requiredDays;
}

function stateOf(id: string, kind: BannerKind, requiredDays: number, age: number): BannerState {
  return { id, kind, requiredDays, unlocked: age >= requiredDays, daysLeft: Math.max(0, requiredDays - age) };
}

/** Tudo o que a tela de perfil precisa: o que está escolhido, o que abriu e qual é o próximo marco. */
export function bannerOverview(banner: string | null, createdAt: number, now: number): BannerOverview {
  const age = ageDays(createdAt, now);
  const items: BannerState[] = [
    ...PRESET_BANNER_IDS.map((id) => stateOf(id, "preset", 0, age)),
    ...REWARD_BANNERS.map((r) => stateOf(r.id, "reward", r.requiredDays, age)),
  ];
  const next = items.find((i) => i.kind === "reward" && !i.unlocked) ?? null;
  return { banner: banner && isBannerId(banner) && isBannerUnlocked(banner, age) ? banner : null, ageDays: age, items, next };
}
