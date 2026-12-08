// Os banners do perfil. As regras (quais ids existem e quando abrem) ficam no servidor
// (server/src/profile/banners.ts); aqui ficam os nomes e a descrição de cada um.
// A arte está em art.tsx.

export const PRESET_IDS = ["andromeda", "carina", "orion", "sirius", "vega", "pleiades", "via-lactea", "halley"] as const;
export const REWARD_IDS = ["d3", "d7", "d31", "y1", "y2", "y3", "y4", "y5", "y6", "y7"] as const;

export type PresetId = (typeof PRESET_IDS)[number];
export type RewardId = (typeof REWARD_IDS)[number];
export type BannerId = PresetId | RewardId;

export interface BannerInfo {
  id: BannerId;
  name: string;
  /** Uma frase sobre o desenho. */
  blurb: string;
  kind: "preset" | "reward";
  /** Dias de conta para abrir (0 = livre). Espelha o servidor. */
  requiredDays: number;
  /** Só os banners de 1 a 7 anos têm movimento. */
  animated: boolean;
  /** 1 a 7 nos banners de aniversário; senão 0. */
  years: number;
}

function preset(id: PresetId, name: string, blurb: string): BannerInfo {
  return { id, name, blurb, kind: "preset", requiredDays: 0, animated: false, years: 0 };
}

function days(id: RewardId, requiredDays: number, name: string, blurb: string): BannerInfo {
  return { id, name, blurb, kind: "reward", requiredDays, animated: false, years: 0 };
}

function years(n: number, name: string, blurb: string): BannerInfo {
  return { id: `y${n}` as RewardId, name, blurb, kind: "reward", requiredDays: n * 365, animated: true, years: n };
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
  days("d31", 31, "Lua Cheia", "Um mês de viagem, sob a lua cheia."),

  years(1, "Primeira Volta", "Um ano: estrelas que piscam e um satélite em órbita."),
  years(2, "Cometa Viajante", "Dois anos: um cometa cruza o céu sem pressa."),
  years(3, "Aurora", "Três anos: faixas de aurora ondulando sobre as montanhas."),
  years(4, "Nebulosa Viva", "Quatro anos: nuvens de gás que respiram e um anel que gira."),
  years(5, "Pulsar", "Cinco anos: uma estrela de nêutrons com feixes giratórios e ondas."),
  years(6, "Horizonte de Eventos", "Seis anos: um buraco negro dobrando a luz ao redor."),
  years(7, "Supernova", "Sete anos: a explosão de uma estrela, em ouro. O mais raro."),
];

const BY_ID = new Map<string, BannerInfo>(BANNERS.map((b) => [b.id, b]));

export function parseBanner(value: unknown): BannerId | null {
  return typeof value === "string" && BY_ID.has(value) ? (value as BannerId) : null;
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
