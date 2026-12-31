// Mensagens salvas (lista pessoal, no servidor). Um cache de módulo, para o botão "Salvar" de cada mensagem e a lista saberem
// o mesmo estado sem pedir de novo a cada painel. Convidado recebe sempre a lista vazia.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { listSavedMessages, setMessageSaved, type SavedMessageItem } from "../api";

let items: SavedMessageItem[] | null = null;
let keys: ReadonlySet<string> = new Set();
let limit = 100;
let version = 0;
/** De quem é a lista em memória (outra conta no mesmo navegador não pode ver a lista da anterior). */
let owner: string | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

export function savedKey(channelId: string, id: number): string {
  return `${channelId}#${id}`;
}

function emit(): void {
  version++;
  for (const listener of listeners) listener();
}

function apply(next: SavedMessageItem[], max: number): void {
  items = next;
  limit = max;
  keys = new Set(next.map((i) => savedKey(i.channelId, i.message.id)));
  emit();
}

/** Busca a lista no servidor (uma vez por vez). */
export function reloadSaved(): Promise<void> {
  if (!inflight) {
    inflight = listSavedMessages()
      .then((r) => apply(r.items, r.limit))
      .catch(() => undefined)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Salva ou tira da lista, já atualizando o botão; se o servidor recusar, desfaz e devolve o erro. */
export async function toggleSaved(channelId: string, id: number, on: boolean): Promise<void> {
  const key = savedKey(channelId, id);
  const before = keys;
  const next = new Set(before);
  if (on) next.add(key);
  else next.delete(key);
  keys = next;
  emit();
  try {
    await setMessageSaved(channelId, id, on);
    void reloadSaved();
  } catch (err) {
    keys = before;
    emit();
    throw err;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** O estado das salvas para a tela. `enabled` false (convidado) não pede nada ao servidor; `ownerId` = a conta atual. */
export function useSaved(enabled: boolean, ownerId: string | null): { items: SavedMessageItem[]; keys: ReadonlySet<string>; limit: number; loaded: boolean; reload: () => Promise<void> } {
  useSyncExternalStore(subscribe, () => version, () => 0);
  // Trocou de conta: esquece a lista da anterior antes de pedir a nova.
  if (owner !== ownerId) {
    owner = ownerId;
    items = null;
    keys = new Set();
  }
  useEffect(() => {
    if (enabled && items === null) void reloadSaved();
  }, [enabled, ownerId]);
  const reload = useCallback(() => reloadSaved(), []);
  return { items: items ?? [], keys, limit, loaded: items !== null, reload };
}
