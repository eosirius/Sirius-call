// Ordem das constelações na coluna da esquerda: cada pessoa arruma do seu jeito ("Mover para cima/baixo" no menu da
// constelação). É uma escolha deste aparelho, guardada no navegador (não vai para o servidor). Constelação nova, que ainda
// não está na lista, entra no fim; constelação que a pessoa deixou some da lista na próxima vez que ela for reordenada.

const KEY = "discord-lite:group-order";
const EVENT = "discord-lite:group-order-changed";
/** Só guardamos até isto (mais do que qualquer pessoa tem: o limite por conta é bem menor). */
export const MAX_ORDER = 200;

let cache: { raw: string | null; order: string[] } = { raw: null, order: [] };

/** O que foi guardado (ids sem repetição; lixo no armazenamento é ignorado). */
export function loadGroupOrder(): string[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cache.order;
  }
  if (raw === cache.raw) return cache.order;
  const order: string[] = [];
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) for (const id of parsed) if (typeof id === "string" && id !== "" && !order.includes(id) && order.length < MAX_ORDER) order.push(id);
  } catch {
    order.length = 0;
  }
  cache = { raw, order };
  return order;
}

/** Põe `items` na ordem guardada; o que não está nela fica no fim, na ordem em que veio. Nunca perde nem repete item. */
export function applyGroupOrder<T extends { id: string }>(items: readonly T[], order: readonly string[]): T[] {
  if (order.length === 0) return [...items];
  const position = new Map<string, number>();
  order.forEach((id, index) => {
    if (!position.has(id)) position.set(id, index);
  });
  const known = items.filter((item) => position.has(item.id)).sort((a, b) => (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0));
  return [...known, ...items.filter((item) => !position.has(item.id))];
}

/** A nova ordem (ids visíveis) depois de mover `id` `delta` casas (negativo = para cima). Fora dos limites ou id desconhecido = igual. */
export function moveInOrder(visibleIds: readonly string[], id: string, delta: number): string[] {
  const from = visibleIds.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= visibleIds.length || delta === 0) return [...visibleIds];
  const next = [...visibleIds];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

export function saveGroupOrder(order: readonly string[]): void {
  const clean = order.slice(0, MAX_ORDER);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    cache = { raw: null, order: clean };
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Para useSyncExternalStore. */
export function subscribeGroupOrder(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

export function groupOrderSnapshot(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return JSON.stringify(cache.order);
  }
}
