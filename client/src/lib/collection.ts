import type { BannerState, Collection, FrameState } from "./api";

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
  for (const frame of collection.frames.items) row(frame.requiredDays).frame = frame;
  return [...byDays.values()].sort((a, b) => a.days - b.days);
}

