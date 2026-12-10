// Os banners do perfil. As regras (quais ids existem e quando abrem) ficam no servidor
// (server/src/profile/banners.ts); aqui ficam os nomes e a descrição de cada um.
// A arte está em art.tsx.

export const PRESET_IDS = ["andromeda", "carina", "orion", "sirius", "vega", "pleiades", "via-lactea", "halley"] as const;
export const MONTH_IDS = ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "m10", "m11", "m12"] as const;
export const REWARD_IDS = ["d3", "d7", ...MONTH_IDS] as const;
/** Banners que só se ganham por conquista (veja server/src/profile/achievements.ts). */
export const ACHIEVEMENT_IDS = ["ab_voz", "ab_live", "ab_dias", "ab_reveillon"] as const;

export type PresetId = (typeof PRESET_IDS)[number];
export type RewardId = (typeof REWARD_IDS)[number];
export type AchievementBannerId = (typeof ACHIEVEMENT_IDS)[number];
export type BannerId = PresetId | RewardId | AchievementBannerId;

/** A foto própria do banner é descrita por "u:<chave>" (veja server/src/profile/banners.ts). Não faz parte de `BannerId`. */
export const PHOTO_KEY = /^[a-f0-9]{24}$/;

export interface BannerInfo {
  id: BannerId;
  name: string;
  /** Uma frase sobre o desenho. */
  blurb: string;
  kind: "preset" | "reward" | "achievement";
  /** Dias de conta para abrir (0 = livre). Espelha o servidor. */
  requiredDays: number;
  /** Só os banners de 1 mês a 1 ano têm movimento. */
  animated: boolean;
  /** 1 a 12 nos banners de meses (12 = 1 ano); senão 0. */
  month: number;
}

function preset(id: PresetId, name: string, blurb: string): BannerInfo {
  return { id, name, blurb, kind: "preset", requiredDays: 0, animated: false, month: 0 };
}

function days(id: RewardId, requiredDays: number, name: string, blurb: string): BannerInfo {
  return { id, name, blurb, kind: "reward", requiredDays, animated: false, month: 0 };
}

function month(n: number, name: string, blurb: string): BannerInfo {
  return { id: `m${n}` as RewardId, name, blurb, kind: "reward", requiredDays: n >= 12 ? 365 : n * 30, animated: true, month: n };
}

export const BANNERS: readonly BannerInfo[] = [
  preset("andromeda", "Andrômeda", "A galáxia vizinha, de lado, com o núcleo dourado."),
  preset("carina", "Nebulosa da Carina", "Pilares de gás e poeira em laranja e magenta."),
  preset("orion", "Nebulosa de Órion", "O Cinturão e o berçário de estrelas rosado."),
  preset("sirius", "Sirius", "A estrela mais brilhante do céu noturno."),
  preset("vega", "Vega", "A estrela azul-branca da Lira."),
  preset("pleiades", "Plêiades", "As Sete Irmãs, azuis, num véu de poeira."),
  preset("via-lactea", "Via Láctea", "A faixa da nossa galáxia cruzando o céu."),
  preset("halley", "Cometa Halley", "Um cometa de cauda longa passando perto."),

  days("d3", 3, "Primeira Noite", "O começo: um céu ao anoitecer, com a primeira lua."),
  days("d7", 7, "Uma Semana", "Sete estrelas ligadas, uma para cada dia."),

  month(1, "Primeira Volta", "1 mês: um planeta, uma lua em órbita e estrelas que piscam."),
  month(2, "Cometa Viajante", "2 meses: um cometa cruza o céu sem pressa."),
  month(3, "Aurora", "3 meses: faixas de aurora ondulando sobre as montanhas."),
  month(4, "Nebulosa Viva", "4 meses: nuvens de gás que respiram e anéis que giram."),
  month(5, "Galáxia Espiral", "5 meses: dois braços de estrelas girando em volta do núcleo."),
  month(6, "Pulsar", "6 meses: uma estrela de nêutrons com feixes giratórios e ondas."),
  month(7, "Chuva de Meteoros", "7 meses: riscos de luz cruzando a noite sobre as montanhas."),
  month(8, "Horizonte de Eventos", "8 meses: um buraco negro dobrando a luz ao redor."),
  month(9, "Eclipse Total", "9 meses: a coroa do Sol em volta da Lua, com o anel de diamante."),
  month(10, "Portal", "10 meses: um portal de anéis e raios girando em direções opostas."),
  month(11, "Quasar", "11 meses: o núcleo mais brilhante do universo, com jatos de luz."),
  month(12, "Supernova", "1 ano: a explosão de uma estrela, em ouro. O mais raro."),

  achievement("ab_voz", "Ondas de Voz", "Ondas de som se espalhando pelo céu. Conquista: Papo de Constelação."),
  achievement("ab_live", "Sinal Forte", "Uma antena transmitindo para as estrelas. Conquista: Sinal Forte."),
  achievement("ab_dias", "Fases da Lua", "Um mês de luas, uma por dia de presença. Conquista: Constância."),
  achievement("ab_reveillon", "Réveillon", "Fogos de artifício na virada do ano. Conquista de temporada."),
];

function achievement(id: AchievementBannerId, name: string, blurb: string): BannerInfo {
  return { id, name, blurb, kind: "achievement", requiredDays: 0, animated: true, month: 0 };
}

const BY_ID = new Map<string, BannerInfo>(BANNERS.map((b) => [b.id, b]));

export function parseBanner(value: unknown): BannerId | null {
  return typeof value === "string" && BY_ID.has(value) ? (value as BannerId) : null;
}

/** "u:<chave>": a foto própria do banner. Devolve a chave ou null. */
export function bannerPhotoKey(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("u:")) return null;
  const key = value.slice(2);
  return PHOTO_KEY.test(key) ? key : null;
}

export function bannerInfo(id: BannerId): BannerInfo {
  return BY_ID.get(id)!;
}

/** O LiveKit entrega avatar e banner de cada participante no "metadata" (JSON pequeno, só o servidor escreve). */
export function bannerFromMetadata(metadata: string | undefined | null): BannerId | null {
  if (!metadata) return null;
  try {
    return parseBanner((JSON.parse(metadata) as { banner?: unknown } | null)?.banner);
  } catch {
    return null;
  }
}

/** "falta 1 dia", "faltam 12 dias", "faltam cerca de 5 meses", "faltam cerca de 3 anos". */
export function daysLeftText(daysLeft: number): string {
  if (daysLeft <= 0) return "desbloqueado";
  if (daysLeft === 1) return "falta 1 dia";
  if (daysLeft < 60) return `faltam ${daysLeft} dias`;
  if (daysLeft < 365) return `faltam cerca de ${Math.round(daysLeft / 30)} meses`;
  const yrs = Math.max(1, Math.round(daysLeft / 365));
  return `faltam cerca de ${yrs} ${yrs === 1 ? "ano" : "anos"}`;
}

/** Quanto do caminho até o próximo marco já foi feito, de 0 a 1 (do marco anterior até ele). */
export function milestoneProgress(ageDays: number, previousDays: number, nextDays: number): number {
  if (nextDays <= previousDays) return 1;
  return Math.min(1, Math.max(0, (ageDays - previousDays) / (nextDays - previousDays)));
}

/** O marco de um banner em palavras: "3 dias", "1 mês", "5 meses", "1 ano". */
export function bannerMilestone(info: BannerInfo): string {
  if (info.kind === "achievement") return "Conquista";
  if (info.month >= 12) return "1 ano";
  if (info.month === 1) return "1 mês";
  if (info.month > 1) return `${info.month} meses`;
  return `${info.requiredDays} dias`;
}
