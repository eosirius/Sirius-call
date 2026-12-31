// Aniversário: só dia e mês (nunca o ano, nem a idade), opcional. Quem divide uma constelação com a pessoa vê o 🎂 no dia
// (lista de membros e cartão). Só contas têm; convidado não. A conta ainda entra em "Baixar meus dados".
import { nameInGroup } from "../groups/nicknames.js";
import type { DbStore } from "../storage/database.js";

export interface Birthday {
  day: number;
  month: number;
}

/** Dias de cada mês; fevereiro com 29 para quem nasceu em 29/02. */
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const isInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

/** `{day, month}` válido, ou null/ausente para apagar. Dia 31 de abril, mês 13 ou texto: erro. */
export function parseBirthday(value: unknown): { ok: true; birthday: Birthday | null } | { ok: false; error: string } {
  if (value === null || value === undefined) return { ok: true, birthday: null };
  if (typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Informe o dia e o mês." };
  const { day, month } = value as Record<string, unknown>;
  if (!isInt(month) || month < 1 || month > 12) return { ok: false, error: "Escolha um mês válido." };
  if (!isInt(day) || day < 1 || day > DAYS_IN_MONTH[month - 1]) return { ok: false, error: "Esse dia não existe nesse mês." };
  return { ok: true, birthday: { day, month } };
}

/** Lê o que está guardado na conta (campo opcional): só devolve se ainda for um dia e mês válidos. */
export function birthdayOf(db: DbStore, subjectId: string): Birthday | null {
  const stored = db.get().users.find((u) => u.id === subjectId)?.birthday;
  if (!stored) return null;
  const parsed = parseBirthday(stored);
  return parsed.ok ? parsed.birthday : null;
}

/** Grava (ou apaga, com null) o aniversário da conta. Devolve false se a conta não existe. */
export async function setBirthday(db: DbStore, subjectId: string, birthday: Birthday | null): Promise<boolean> {
  return db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (!user) return false;
    if (birthday === null) delete user.birthday;
    else user.birthday = { day: birthday.day, month: birthday.month };
    return true;
  });
}

/** Brasília não tem horário de verão: UTC-3 fixo, como as conquistas (profile/achievements.ts). */
const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Quantos dias faltam para o aniversário (0 = hoje), pelo dia de Brasília. 29/02 comemora em 28/02 nos anos comuns. */
export function daysUntil(birthday: Birthday, now: number): number {
  const local = new Date(now - BRT_OFFSET_MS);
  const year = local.getUTCFullYear();
  const today = Date.UTC(year, local.getUTCMonth(), local.getUTCDate());
  const celebrated = (y: number) => (birthday.month === 2 && birthday.day === 29 && !isLeap(y) ? 28 : birthday.day);
  let next = Date.UTC(year, birthday.month - 1, celebrated(year));
  if (next < today) next = Date.UTC(year + 1, birthday.month - 1, celebrated(year + 1));
  return Math.round((next - today) / DAY_MS);
}

export interface UpcomingBirthday {
  id: string;
  name: string;
  day: number;
  month: number;
  /** 0 = hoje. */
  days: number;
}

export const UPCOMING_BIRTHDAYS_MAX = 8;

/**
 * Os próximos aniversários de quem divide uma constelação com `viewerId` (sem a própria pessoa), do mais perto ao mais longe.
 * Uma pessoa em várias constelações aparece uma vez, com o nome da primeira (apelido ou nome da conta). Convidado não tem aniversário.
 */
export function upcomingBirthdays(db: DbStore, viewerId: string, now: number = Date.now(), limit: number = UPCOMING_BIRTHDAYS_MAX): UpcomingBirthday[] {
  const data = db.get();
  const seen = new Map<string, UpcomingBirthday>();
  for (const group of data.groups) {
    if (!group.memberIds.includes(viewerId)) continue;
    for (const id of group.memberIds) {
      if (id === viewerId || seen.has(id)) continue;
      const account = data.users.find((u) => u.id === id);
      if (!account) continue;
      const parsed = parseBirthday(account.birthday);
      if (!parsed.ok || parsed.birthday === null) continue;
      seen.set(id, { id, name: nameInGroup(group, id, account.username), day: parsed.birthday.day, month: parsed.birthday.month, days: daysUntil(parsed.birthday, now) });
    }
  }
  return [...seen.values()].sort((a, b) => a.days - b.days || a.name.localeCompare(b.name, "pt-BR")).slice(0, Math.max(0, limit));
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** A resposta de "/aniversarios": uma linha curta por pessoa. */
export function birthdaysNotice(list: readonly UpcomingBirthday[]): string {
  if (list.length === 0) return "Ninguém das suas constelações contou o aniversário ainda. Cada um escolhe em Configurações → Perfil.";
  const parts = list.map((b) => {
    const when = b.days === 0 ? "hoje 🎂" : b.days === 1 ? "amanhã" : `em ${b.days} dias (${b.day} de ${MONTHS[b.month - 1]})`;
    return `${b.name}: ${when}`;
  });
  return `Próximos aniversários — ${parts.join(" · ")}`;
}
