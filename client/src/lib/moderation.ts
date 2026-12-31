// Timeout, modo lento e AutoMod: textos e escolhas do lado do app. Quem decide é o servidor (server/src/groups/moderation.ts).

/** Os intervalos do modo lento (os mesmos do servidor). 0 = desligado. */
export const SLOWMODE_CHOICES: readonly { ms: number; label: string }[] = [
  { ms: 0, label: "Desligado" },
  { ms: 5_000, label: "5 s" },
  { ms: 10_000, label: "10 s" },
  { ms: 30_000, label: "30 s" },
  { ms: 60_000, label: "1 min" },
  { ms: 300_000, label: "5 min" },
  { ms: 600_000, label: "10 min" },
  { ms: 1_800_000, label: "30 min" },
];

/** Duração do timeout: a lista do menu. `confirm` pede um segundo clique (mais de 1 hora). */
export const TIMEOUT_CHOICES: readonly { ms: number; label: string; confirm: boolean }[] = [
  { ms: 60_000, label: "1 minuto", confirm: false },
  { ms: 5 * 60_000, label: "5 minutos", confirm: false },
  { ms: 10 * 60_000, label: "10 minutos", confirm: false },
  { ms: 60 * 60_000, label: "1 hora", confirm: false },
  { ms: 24 * 60 * 60_000, label: "1 dia", confirm: true },
  { ms: 7 * 24 * 60 * 60_000, label: "7 dias", confirm: true },
];

/** Limites do timeout (os mesmos do servidor) para a duração personalizada, em minutos. */
export const TIMEOUT_CUSTOM = { minMinutes: 1, maxMinutes: 28 * 24 * 60 } as const;

/** "12 s", "4 min 12 s", "1 h 3 min", "2 d 4 h": quanto falta (para contadores). */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  if (total < 60) return `${total} s`;
  const min = Math.floor(total / 60);
  if (min < 60) return `${min} min${min < 10 ? ` ${total % 60} s` : ""}`;
  const hours = Math.floor(min / 60);
  if (hours < 48) return `${hours} h${min % 60 > 0 ? ` ${min % 60} min` : ""}`;
  const days = Math.floor(hours / 24);
  return `${days} d${hours % 24 > 0 ? ` ${hours % 24} h` : ""}`;
}

/** O texto curto de uma duração fixa do modo lento ou timeout: "30 s", "5 min", "2 h"... */
export function formatSpan(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec} s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  if (sec < 172_800) return `${Math.round(sec / 3600)} h`;
  return `${Math.round(sec / 86_400)} d`;
}

/** Limites de pessoas que o menu do canal de voz oferece (null = sem limite). O servidor aceita qualquer inteiro de 2 a 99. */
export const USER_LIMIT_CHOICES: readonly { limit: number | null; label: string }[] = [
  { limit: null, label: "Sem limite" },
  { limit: 2, label: "2 pessoas" },
  { limit: 3, label: "3 pessoas" },
  { limit: 4, label: "4 pessoas" },
  { limit: 5, label: "5 pessoas" },
  { limit: 6, label: "6 pessoas" },
  { limit: 8, label: "8 pessoas" },
  { limit: 10, label: "10 pessoas" },
];
