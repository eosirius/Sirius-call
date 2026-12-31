/** Aniversário (só dia e mês): nomes, regras de "hoje" e textos. Puro, sem React. O servidor valida (profile/birthday.ts). */

export interface Birthday {
  day: number;
  month: number;
}

export const MONTH_NAMES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"] as const;

/** Dias de cada mês nas listas do perfil (fevereiro com 29 para quem nasceu em 29/02). */
export function daysInMonth(month: number): number {
  return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31;
}

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** O dia do aniversário neste ano: 29/02 cai em 28/02 nos anos que não são bissextos. */
function celebratedDay(birthday: Birthday, year: number): number {
  return birthday.month === 2 && birthday.day === 29 && !isLeap(year) ? 28 : birthday.day;
}

/** Meses/dias que o app aceita; qualquer outra coisa (dado velho ou quebrado) conta como "sem aniversário". */
export function validBirthday(value: unknown): Birthday | null {
  if (typeof value !== "object" || value === null) return null;
  const { day, month } = value as Record<string, unknown>;
  if (typeof day !== "number" || typeof month !== "number" || !Number.isInteger(day) || !Number.isInteger(month)) return null;
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(month)) return null;
  return { day, month };
}

/** Quantos dias faltam para o próximo aniversário (0 = hoje), pelo calendário do aparelho. */
export function daysUntilBirthday(birthday: Birthday, now: Date = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), birthday.month - 1, celebratedDay(birthday, now.getFullYear()));
  if (next.getTime() < today.getTime()) next = new Date(now.getFullYear() + 1, birthday.month - 1, celebratedDay(birthday, now.getFullYear() + 1));
  return Math.round((next.getTime() - today.getTime()) / 86_400_000);
}

export const isBirthdayToday = (birthday: Birthday | null | undefined, now: Date = new Date()): boolean => {
  const valid = validBirthday(birthday);
  return valid !== null && daysUntilBirthday(valid, now) === 0;
};

/** "7 de setembro". */
export function birthdayLabel(birthday: Birthday): string {
  return `${birthday.day} de ${MONTH_NAMES[birthday.month - 1]}`;
}

/** Frase para o cartão: só quando é hoje, amanhã ou nos próximos 7 dias; senão null (o cartão não mostra). */
export function birthdayNote(value: unknown, now: Date = new Date()): string | null {
  const birthday = validBirthday(value);
  if (!birthday) return null;
  const days = daysUntilBirthday(birthday, now);
  if (days === 0) return "🎂 Faz aniversário hoje!";
  if (days === 1) return "🎂 Aniversário amanhã";
  if (days <= 7) return `🎂 Aniversário em ${days} dias (${birthdayLabel(birthday)})`;
  return null;
}

/** "2026-12-31": o dia do calendário do aparelho, para lembrar em qual dia o parabéns já foi dado. */
export function dayKey(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Dar os parabéns agora? Só no meu aniversário e uma vez por dia (`lastGreeted` = o dia em que já mostramos, ou null). */
export function shouldGreet(birthday: unknown, lastGreeted: string | null, now: Date = new Date()): boolean {
  return isBirthdayToday(validBirthday(birthday), now) && lastGreeted !== dayKey(now);
}
