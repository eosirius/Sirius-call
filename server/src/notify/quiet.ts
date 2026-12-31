import type { QuietHours } from "../storage/types.js";

/**
 * Horário silencioso: uma faixa do dia (em minutos desde a meia-noite, horário de Brasília) em que a conta não recebe
 * aviso com o app fechado. A faixa pode passar da meia-noite (ex.: 23:00 a 07:00). O app também fica sem som de aviso.
 * Brasília não tem mais horário de verão: o fuso é fixo (UTC-3), como no resto do app (dia de uso das conquistas, filtros da busca).
 */
export const BRT_OFFSET_MIN = -3 * 60;
const DAY = 24 * 60;

function minuteOfDay(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < DAY ? value : null;
}

/** Lê o corpo: `null` = desligar; objeto `{from, to}` válido = ligar. Devolve a mensagem do problema se vier outra coisa. */
export function parseQuiet(value: unknown): QuietHours | null | string {
  if (value === null) return null;
  if (typeof value !== "object" || Array.isArray(value)) return "Horário silencioso inválido.";
  const input = value as { from?: unknown; to?: unknown };
  const from = minuteOfDay(input.from);
  const to = minuteOfDay(input.to);
  if (from === null || to === null) return "O horário silencioso precisa de início e fim (0 a 1439 minutos).";
  if (from === to) return "O início e o fim do horário silencioso não podem ser iguais.";
  return { from, to };
}

/** A hora `nowMs` cai dentro da faixa? `from` vale, `to` já não (07:00 acabou). Sem faixa = nunca. */
export function isQuietAt(quiet: QuietHours | undefined | null, nowMs: number): boolean {
  if (!quiet) return false;
  const local = (((Math.floor(nowMs / 60000) + BRT_OFFSET_MIN) % DAY) + DAY) % DAY;
  return quiet.from < quiet.to ? local >= quiet.from && local < quiet.to : local >= quiet.from || local < quiet.to;
}
