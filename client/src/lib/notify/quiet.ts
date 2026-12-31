import type { QuietHours } from "./levels";

// Horário silencioso: mesma regra do servidor (server/src/notify/quiet.ts). Fuso fixo de Brasília (UTC-3, sem horário de verão),
// faixa em minutos desde a meia-noite; `from` vale, `to` já não; `from` > `to` passa da meia-noite.

const BRT_OFFSET_MIN = -3 * 60;
const DAY = 24 * 60;

export function isQuietNow(quiet: QuietHours | undefined | null, nowMs: number): boolean {
  if (!quiet) return false;
  const local = (((Math.floor(nowMs / 60000) + BRT_OFFSET_MIN) % DAY) + DAY) % DAY;
  return quiet.from < quiet.to ? local >= quiet.from && local < quiet.to : local >= quiet.from || local < quiet.to;
}

/** "23:00" -> 1380. Devolve null se não for HH:MM válido. */
export function parseClock(text: string): number | null {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** 1380 -> "23:00". */
export function formatClock(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
