// Lê "quando" de um /lembrar. Funções puras (o relógio entra como argumento), por isso o teste usa horas fixas.
//
// Aceita:
//   tempo relativo: 20min · 2h30m · 2h30 · 1d · 90s · 1 hora · em 5 minutos · 1d2h
//   dia e hora:     amanhã 9h · hoje 21:30 · depois de amanhã às 8h · sexta 20h · sábado (9h por padrão)
//   data:           25/12 20:00 · 25/12 (9h por padrão) · 25/12/2027 8h30
//   só a hora:      21:30 (hoje; se já passou, amanhã)
// Horas em horário de Brasília (o app é de um grupo de amigos do Brasil; o Brasil não tem mais horário de verão: UTC-3 fixo).
// O que sobra depois do "quando" é o texto do lembrete.

export const REMINDER_TIME_LIMITS = { minMs: 10_000, maxMs: 365 * 24 * 3600_000 } as const;

const BRT_OFFSET_MS = -3 * 3600_000;
const DEFAULT_HOUR = 9;

export type WhenResult = { ok: true; dueAt: number; rest: string } | { ok: false; message: string };

interface Local {
  year: number;
  month: number; // 0-11
  day: number;
  dow: number; // 0 = domingo
}

const localOf = (ms: number): Local => {
  const d = new Date(ms + BRT_OFFSET_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(), dow: d.getUTCDay() };
};
const fromLocal = (year: number, month: number, day: number, hour: number, minute: number): number => Date.UTC(year, month, day, hour, minute) - BRT_OFFSET_MS;

const UNIT_MS: [RegExp, number][] = [
  [/^(?:semanas?|sem|w)$/i, 7 * 86_400_000],
  [/^(?:dias?|d)$/i, 86_400_000],
  [/^(?:horas?|hrs?|h)$/i, 3_600_000],
  [/^(?:minutos?|mins?|m)$/i, 60_000],
  [/^(?:segundos?|segs?|s)$/i, 1000],
];
const UNIT = "semanas?|sem|dias?|horas?|hrs?|minutos?|mins?|segundos?|segs?|[wdhms]";
const UNIT_TOKEN = new RegExp(`^\\s*(\\d{1,6})\\s*(${UNIT})(?![\\p{L}])`, "iu");

const WEEKDAYS: [RegExp, number][] = [
  [/^domingo/i, 0],
  [/^segunda(?:-feira)?/i, 1],
  [/^ter[çc]a(?:-feira)?/i, 2],
  [/^quarta(?:-feira)?/i, 3],
  [/^quinta(?:-feira)?/i, 4],
  [/^sexta(?:-feira)?/i, 5],
  [/^s[áa]bado/i, 6],
];

// "às 9h", "9h30", "9:30", "21:00". O que vem depois não pode ser mais número ou letra ("9horas" não é hora marcada).
const CLOCK = /^(?:\s*(?:[àa]s|a)\s+|\s+)?(\d{1,2})(?::(\d{2})|\s?h(?:(\d{2}))?)(?![\d\p{L}])/iu;

function clockOf(text: string): { hour: number; minute: number; length: number } | { error: string } | null {
  const m = CLOCK.exec(text);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] !== undefined ? Number(m[2]) : m[3] !== undefined ? Number(m[3]) : 0;
  if (hour > 23 || minute > 59) return { error: `Horário inválido: ${m[1]}${m[2] !== undefined ? `:${m[2]}` : "h"}.` };
  return { hour, minute, length: m[0].length };
}

function finish(dueAt: number, rest: string, now: number): WhenResult {
  if (dueAt < now + REMINDER_TIME_LIMITS.minMs) {
    return { ok: false, message: dueAt <= now ? "Esse horário já passou." : "O lembrete mais curto é de 10 segundos." };
  }
  if (dueAt > now + REMINDER_TIME_LIMITS.maxMs) return { ok: false, message: "O lembrete mais distante é de 1 ano." };
  return { ok: true, dueAt, rest: rest.trim() };
}

export const WHEN_HELP = "Diga quando: 20min, 2h30m, amanhã 9h, sexta 20h ou 25/12 20:00.";

export function parseWhen(input: string, nowMs: number): WhenResult {
  const text = input.trim();
  const today = localOf(nowMs);

  // 1) Data: 25/12, 25/12/2027, com hora opcional.
  const date = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?![\d/])/.exec(text);
  if (date) {
    const day = Number(date[1]);
    const month = Number(date[2]) - 1;
    const explicitYear = date[3] ? (date[3].length === 2 ? 2000 + Number(date[3]) : Number(date[3])) : null;
    const after = text.slice(date[0].length);
    const clock = clockOf(after);
    if (clock && "error" in clock) return { ok: false, message: clock.error };
    const hour = clock ? clock.hour : DEFAULT_HOUR;
    const minute = clock ? clock.minute : 0;
    let year = explicitYear ?? today.year;
    let due = fromLocal(year, month, day, hour, minute);
    if (explicitYear === null && due <= nowMs) {
      year += 1;
      due = fromLocal(year, month, day, hour, minute);
    }
    const check = new Date(due + BRT_OFFSET_MS);
    if (month < 0 || month > 11 || day < 1 || check.getUTCDate() !== day || check.getUTCMonth() !== month) return { ok: false, message: `Data inválida: ${date[1]}/${date[2]}.` };
    return finish(due, clock ? after.slice(clock.length) : after, nowMs);
  }

  // 2) hoje / amanhã / depois de amanhã / dia da semana, com hora (amanhã e dia da semana: 9h se não disser).
  const word = /^(hoje|amanh[ãa]|depois\s+de\s+amanh[ãa])(?![\p{L}])/iu.exec(text);
  const weekday = word ? null : WEEKDAYS.map(([re, dow]) => ({ m: re.exec(text), dow })).find((w) => w.m && !/^\p{L}/u.test(text.slice(w.m[0].length)));
  if (word || weekday) {
    const matched = word ? word[0] : weekday!.m![0];
    const after = text.slice(matched.length);
    const clock = clockOf(after);
    if (clock && "error" in clock) return { ok: false, message: clock.error };
    const isToday = word ? /^hoje/i.test(word[1]) : false;
    if (isToday && !clock) return { ok: false, message: "Diga a hora: /lembrar hoje 21h tirar a pizza" };
    const hour = clock ? clock.hour : DEFAULT_HOUR;
    const minute = clock ? clock.minute : 0;
    let dayOffset: number;
    if (word) dayOffset = isToday ? 0 : /^depois/i.test(word[1]) ? 2 : 1;
    else {
      dayOffset = (weekday!.dow - today.dow + 7) % 7;
      if (dayOffset === 0 && fromLocal(today.year, today.month, today.day, hour, minute) <= nowMs) dayOffset = 7;
    }
    const due = fromLocal(today.year, today.month, today.day + dayOffset, hour, minute);
    return finish(due, clock ? after.slice(clock.length) : after, nowMs);
  }

  // 3) Só a hora com dois-pontos (21:30): hoje, ou amanhã se já passou.
  const bare = /^(\d{1,2}):(\d{2})(?![\d\p{L}])/u.exec(text);
  if (bare) {
    const hour = Number(bare[1]);
    const minute = Number(bare[2]);
    if (hour > 23 || minute > 59) return { ok: false, message: `Horário inválido: ${bare[0]}.` };
    let due = fromLocal(today.year, today.month, today.day, hour, minute);
    if (due <= nowMs) due = fromLocal(today.year, today.month, today.day + 1, hour, minute);
    return finish(due, text.slice(bare[0].length), nowMs);
  }

  // 4) Tempo relativo: 20min, 2h30m, 2h30, 1d2h, "em 5 minutos".
  let rest = text.replace(/^em\s+/i, "");
  let total = 0;
  let parts = 0;
  for (;;) {
    const token = UNIT_TOKEN.exec(rest);
    if (!token) break;
    const unit = UNIT_MS.find(([re]) => re.test(token[2]));
    if (!unit) break;
    total += Number(token[1]) * unit[1];
    parts++;
    rest = rest.slice(token[0].length);
    // "2h30" = 2h30min (o 30 colado, sem unidade, vale minutos); só depois de horas.
    if (unit[1] === 3_600_000) {
      const short = /^(\d{1,2})(?![\d:\p{L}])/u.exec(rest);
      if (short && Number(short[1]) < 60) {
        total += Number(short[1]) * 60_000;
        rest = rest.slice(short[0].length);
      }
    }
    if (total > REMINDER_TIME_LIMITS.maxMs * 2) break;
  }
  if (parts === 0) return { ok: false, message: WHEN_HELP };
  return finish(nowMs + total, rest, nowMs);
}
