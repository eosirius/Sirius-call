// Limite de pessoas num canal de voz (como o "Limite de usuários" do Discord). Palco e texto não têm.
import { subjectOfIdentity } from "../profile/activity.js";
import type { ChannelRecord } from "../storage/types.js";

export const USER_LIMIT = { min: 2, max: 99 } as const;

export type ParsedUserLimit = { ok: true; value: number | null } | { ok: false };

/** `null` (ou 0) tira o limite; senão um inteiro de 2 a 99. */
export function parseUserLimit(raw: unknown): ParsedUserLimit {
  if (raw === null || raw === 0) return { ok: true, value: null };
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < USER_LIMIT.min || raw > USER_LIMIT.max) return { ok: false };
  return { ok: true, value: raw };
}

/** Só canal de voz comum tem limite (palco e texto não). */
export function canHaveUserLimit(channel: Pick<ChannelRecord, "type">): boolean {
  return channel.type === undefined;
}

/**
 * A sala está cheia para esta pessoa? Conta PESSOAS (não conexões): quem já está na sala (em outra aba, por exemplo) não ocupa
 * um lugar a mais e sempre pode reconectar. `bypass` = quem pode tirar gente da chamada entra mesmo com a sala cheia.
 */
export function roomIsFull(limit: number | undefined, participantIdentities: string[], subjectId: string, bypass: boolean): boolean {
  if (limit === undefined || bypass) return false;
  const people = new Set(participantIdentities.map(subjectOfIdentity));
  if (people.has(subjectId)) return false;
  return people.size >= limit;
}
