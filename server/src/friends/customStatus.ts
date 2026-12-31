// Status personalizado ("Jogando Valorant", com emoji e prazo opcional). Só texto: o app nunca o renderiza como HTML.
import type { DbStore } from "../storage/database.js";
import type { CustomStatusRecord } from "../storage/types.js";

export const CUSTOM_STATUS_LIMITS = { text: 60, maxMinutes: 7 * 24 * 60 } as const;

/** O que os outros veem. */
export interface CustomStatusView {
  text: string;
  emoji: string | null;
}

export type ParsedCustomStatus = { ok: true; value: { text: string; emoji: string | null; minutes: number | null } | null } | { ok: false; error: string };

/** Um único emoji (um "grafema" com figura). Letras, números e texto comum não valem. */
export function isSingleEmoji(value: string): boolean {
  if (value.length === 0 || value.length > 16) return false;
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: string }) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  if (Seg) {
    let count = 0;
    for (const _ of new Seg(undefined, { granularity: "grapheme" }).segment(value)) {
      void _;
      count++;
      if (count > 1) return false;
    }
  }
  const pictographic = /\p{Extended_Pictographic}/u.test(value) || /^[\u{1F1E6}-\u{1F1FF}]{2}$/u.test(value); // 🇧🇷 = duas letras-bandeira
  return pictographic && !/[\p{L}\p{N}]/u.test(value);
}

/** Confere o corpo do pedido. `text: null` (ou tudo vazio) apaga o status. */
export function parseCustomStatus(body: unknown): ParsedCustomStatus {
  const b = (body ?? {}) as Record<string, unknown>;
  const rawText = b.text;
  const rawEmoji = b.emoji;
  if (rawText !== undefined && rawText !== null && typeof rawText !== "string") return { ok: false, error: "Texto do status inválido." };
  if (rawEmoji !== undefined && rawEmoji !== null && typeof rawEmoji !== "string") return { ok: false, error: "Emoji do status inválido." };
  // eslint-disable-next-line no-control-regex
  const text = (typeof rawText === "string" ? rawText : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (text.length > CUSTOM_STATUS_LIMITS.text) return { ok: false, error: `O status aceita até ${CUSTOM_STATUS_LIMITS.text} caracteres.` };
  const emoji = typeof rawEmoji === "string" && rawEmoji.trim() !== "" ? rawEmoji.trim() : null;
  if (emoji !== null && !isSingleEmoji(emoji)) return { ok: false, error: "Use um único emoji." };
  const minutes = b.minutes;
  if (minutes !== undefined && minutes !== null && (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > CUSTOM_STATUS_LIMITS.maxMinutes)) {
    return { ok: false, error: "Duração inválida (de 1 minuto a 7 dias)." };
  }
  if (text === "" && emoji === null) return { ok: true, value: null };
  return { ok: true, value: { text, emoji, minutes: typeof minutes === "number" ? minutes : null } };
}

/** O status que vale AGORA, ou null (sem status ou já vencido: nada precisa ser gravado). */
export function customStatusOf(db: DbStore, id: string, now: number = Date.now()): CustomStatusView | null {
  const record = db.get().users.find((u) => u.id === id)?.customStatus;
  if (!record) return null;
  if (typeof record.until === "number" && record.until <= now) return null;
  return { text: record.text, emoji: record.emoji ?? null };
}

/** Quando o status vence (ms), ou null se vale até a pessoa mudar. */
export function customStatusUntil(db: DbStore, id: string, now: number = Date.now()): number | null {
  const record = db.get().users.find((u) => u.id === id)?.customStatus;
  return record && typeof record.until === "number" && record.until > now ? record.until : null;
}

/** Grava (ou apaga, com null) o status personalizado. Devolve quando vence, ou null. */
export async function setCustomStatus(
  db: DbStore,
  id: string,
  value: { text: string; emoji: string | null; minutes: number | null } | null,
  now: number = Date.now()
): Promise<number | null> {
  let until: number | null = null;
  await db.update((data) => {
    const user = data.users.find((u) => u.id === id);
    if (!user) return;
    if (value === null) {
      delete user.customStatus;
      return;
    }
    const record: CustomStatusRecord = { text: value.text, emoji: value.emoji };
    if (value.minutes !== null) {
      until = now + value.minutes * 60_000;
      record.until = until;
    }
    user.customStatus = record;
  });
  return until;
}
