// Notas privadas sobre outras pessoas ("quem é esse? conheci no jogo X"). Só o autor vê; a outra pessoa nunca fica sabendo.
import type { DbStore } from "../storage/database.js";

export const NOTE_LIMITS = { text: 256, perUser: 200 } as const;

export type NoteResult = { ok: true; text: string | null } | { ok: false; status: number; error: string };

/** Texto da nota: só texto, sem quebras de controle, até 256 caracteres. Vazio apaga. */
export function parseNote(value: unknown): { ok: true; text: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) return { ok: true, text: null };
  if (typeof value !== "string") return { ok: false, error: "A nota precisa ser um texto." };
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (text.length === 0) return { ok: true, text: null };
  if ([...text].length > NOTE_LIMITS.text) return { ok: false, error: `A nota pode ter até ${NOTE_LIMITS.text} caracteres.` };
  return { ok: true, text };
}

/** Minhas notas, só de contas que ainda existem (as de contas apagadas somem na próxima gravação). */
export function listNotes(db: DbStore, ownerId: string): Record<string, string> {
  const data = db.get();
  const owner = data.users.find((u) => u.id === ownerId);
  const out: Record<string, string> = {};
  for (const [id, text] of Object.entries(owner?.notes ?? {})) {
    if (data.users.some((u) => u.id === id)) out[id] = text;
  }
  return out;
}

/** Guarda (ou apaga, com texto null) a nota de `ownerId` sobre `targetId`. */
export async function setNote(db: DbStore, ownerId: string, targetId: string, text: string | null): Promise<NoteResult> {
  if (ownerId === targetId) return { ok: false, status: 400, error: "Você não pode escrever uma nota sobre si mesmo." };
  return db.update((data) => {
    const owner = data.users.find((u) => u.id === ownerId);
    if (!owner) return { ok: false as const, status: 404, error: "Conta não encontrada." };
    if (!data.users.some((u) => u.id === targetId)) return { ok: false as const, status: 404, error: "Não encontrei essa conta." };
    const notes = { ...(owner.notes ?? {}) };
    // Faxina: notas de contas que já não existem.
    for (const id of Object.keys(notes)) if (!data.users.some((u) => u.id === id)) delete notes[id];
    if (text === null) delete notes[targetId];
    else {
      if (!(targetId in notes) && Object.keys(notes).length >= NOTE_LIMITS.perUser) {
        return { ok: false as const, status: 409, error: `Você já tem ${NOTE_LIMITS.perUser} notas. Apague alguma para escrever outra.` };
      }
      notes[targetId] = text;
    }
    if (Object.keys(notes).length > 0) owner.notes = notes;
    else delete owner.notes;
    return { ok: true as const, text };
  });
}
