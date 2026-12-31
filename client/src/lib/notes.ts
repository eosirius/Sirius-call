// Notas privadas sobre pessoas. Um cache de módulo para o cartão do membro mostrar a nota sem pedir de novo a cada abertura.
// Convidado não tem notas (o servidor só atende contas): a lista fica vazia e nada é pedido.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { listNotes, saveNote } from "./api";

let notes: Readonly<Record<string, string>> = {};
let limit = 256;
let version = 0;
let loadedFor: string | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  version++;
  for (const listener of listeners) listener();
}

function load(ownerId: string): Promise<void> {
  if (loadedFor === ownerId) return Promise.resolve();
  if (!inflight) {
    // Outra conta no mesmo navegador não pode ver as notas da anterior.
    notes = {};
    emit();
    inflight = listNotes()
      .then((r) => {
        notes = r.notes;
        limit = r.limit;
        loadedFor = ownerId;
        emit();
      })
      .catch(() => undefined)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Guarda a nota (texto vazio apaga). Atualiza na hora; se o servidor recusar, volta ao que era e devolve o erro. */
export async function writeNote(userId: string, text: string): Promise<void> {
  const before = notes;
  const trimmed = text.trim();
  if ((before[userId] ?? "") === trimmed) return;
  const next = { ...before };
  if (trimmed) next[userId] = trimmed;
  else delete next[userId];
  notes = next;
  emit();
  try {
    await saveNote(userId, trimmed);
  } catch (err) {
    notes = before;
    emit();
    throw err;
  }
}

/** Para testes e para a troca de conta. */
export function resetNotes(): void {
  notes = {};
  loadedFor = null;
  emit();
}

/** As notas da conta `ownerId` (null = convidado ou ninguém: nunca pede nada). */
export function useNotes(ownerId: string | null): { notes: Readonly<Record<string, string>>; limit: number } {
  useSyncExternalStore(
    useCallback((cb: () => void) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    }, []),
    () => version
  );
  useEffect(() => {
    if (ownerId) void load(ownerId);
  }, [ownerId]);
  return { notes: ownerId && loadedFor === ownerId ? notes : {}, limit };
}
