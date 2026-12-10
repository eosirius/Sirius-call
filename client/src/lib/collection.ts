import type { Achievement, BannerState, Collection, Collection as CollectionData, FrameState, Metric, Reward } from "./api";

/** Uma linha da lista: tudo o que abre no mesmo marco de tempo (um banner e/ou uma moldura). */
export interface Milestone {
  days: number;
  label: string;
  banner?: BannerState;
  frame?: FrameState;
}

export function labelOf(days: number): string {
  if (days >= 365) return "1 ano";
  if (days >= 30 && days % 30 === 0) return days === 30 ? "1 mês" : `${days / 30} meses`;
  return `${days} dias`;
}

/** Junta banners de prêmio e molduras pelo marco de dias (3, 7, 30, 60 ... 330, 365). */
export function buildMilestones(collection: Collection): Milestone[] {
  const byDays = new Map<number, Milestone>();
  const row = (days: number): Milestone => {
    let m = byDays.get(days);
    if (!m) {
      m = { days, label: labelOf(days) };
      byDays.set(days, m);
    }
    return m;
  };
  for (const banner of collection.banners.items) if (banner.kind === "reward") row(banner.requiredDays).banner = banner;
  for (const frame of collection.frames.items) if (frame.kind === "time") row(frame.requiredDays).frame = frame;
  return [...byDays.values()].sort((a, b) => a.days - b.days);
}


// ---- Conquistas: textos, progresso e prazos -----------------------------------------------------


const DATE_FORMAT = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/** "1 h 20 min", "45 min", "30 s". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  if (total < 60) return `${total} s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/** O valor de uma meta na unidade certa: tempo, mensagens ou dias. */
export function formatMetric(metric: Metric, value: number): string {
  switch (metric) {
    case "callSeconds":
    case "streamSeconds":
    case "watchSeconds":
      return formatDuration(value);
    case "messages":
      return `${value.toLocaleString("pt-BR")} ${value === 1 ? "mensagem" : "mensagens"}`;
    case "activeDays":
      return `${value} ${value === 1 ? "dia" : "dias"}`;
    case "event":
      return value >= 1 ? "feito" : "ainda não";
  }
}

/** "12 min de 1 h", "37 de 100 mensagens"... Eventos não têm barra de progresso numérica. */
export function progressText(a: Achievement): string {
  if (a.metric === "event") return a.unlocked ? "Você estava lá!" : "Aberta só durante o evento";
  return `${formatMetric(a.metric, a.progress)} de ${formatMetric(a.metric, a.target)}`;
}

/** De 0 a 1. */
export function progressFraction(a: Achievement): number {
  if (a.unlocked) return 1;
  return a.target > 0 ? Math.min(1, Math.max(0, a.progress / a.target)) : 0;
}

/** "3 dias", "5 h", "20 min": o tempo que falta até `ms` milissegundos (sempre arredondando para cima). */
export function timeUntilText(ms: number): string {
  if (ms <= 0) return "agora";
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.ceil(ms / 3_600_000);
  if (hours < 48) return `${hours} h`;
  return `${Math.ceil(ms / 86_400_000)} dias`;
}

export function formatDate(ms: number): string {
  return DATE_FORMAT.format(ms);
}

export function formatDateTime(ms: number): string {
  return DATE_TIME_FORMAT.format(ms);
}

/** Uma frase sobre o prazo da conquista, ou null se ela é permanente e ainda está em andamento. */
export function deadlineText(a: Achievement, now: number): string | null {
  switch (a.status) {
    case "done":
      return a.unlockedAt !== null ? `Conquistada em ${formatDate(a.unlockedAt)}` : "Conquistada";
    case "upcoming":
      return a.from !== null ? `Começa em ${timeUntilText(a.from - now)} (${formatDateTime(a.from)})` : null;
    case "expired":
      return a.until !== null ? `Encerrada em ${formatDateTime(a.until)}. Quem ganhou, guarda para sempre.` : "Encerrada";
    case "active":
      return a.until !== null ? `Termina em ${timeUntilText(a.until - now)} (${formatDateTime(a.until)})` : null;
  }
}

export const STATUS_LABEL: Record<Achievement["status"], string> = {
  done: "Conquistada",
  active: "Em andamento",
  upcoming: "Em breve",
  expired: "Encerrada",
};

/** A conquista que entrega um item (ou undefined se o item vem do tempo de conta). */
export function achievementFor(collection: CollectionData, reward: Reward): Achievement | undefined {
  return collection.achievements.find((a) => a.rewards.some((r) => r.type === reward.type && r.id === reward.id));
}

/** O texto de "como abrir" de qualquer item: o requisito da conquista ou os dias que faltam de conta. */
export function unlockHint(collection: CollectionData, reward: Reward, now: number): string {
  const found = achievementFor(collection, reward);
  if (found) {
    const deadline = deadlineText(found, now);
    return `Conquista "${found.name}": ${found.description}${deadline && found.status !== "done" ? ` ${deadline}.` : ""}`;
  }
  const item =
    reward.type === "banner"
      ? collection.banners.items.find((i) => i.id === reward.id)
      : reward.type === "frame"
        ? collection.frames.items.find((i) => i.id === reward.id)
        : undefined;
  if (item && item.daysLeft > 0) return `Abre com ${item.requiredDays} dias de conta (faltam ${item.daysLeft}).`;
  return "Já aberto.";
}

/** Os itens de uma lista de conquistas agrupados: temporada primeiro (têm prazo), depois as metas de uso. */
export function groupAchievements(list: Achievement[]): { season: Achievement[]; usage: Achievement[] } {
  const rank = { active: 0, upcoming: 1, done: 2, expired: 3 } as const;
  const season = list.filter((a) => a.group === "temporada").sort((x, y) => rank[x.status] - rank[y.status]);
  return { season, usage: list.filter((a) => a.group === "uso") };
}
