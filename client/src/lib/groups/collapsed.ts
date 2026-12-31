// Categorias recolhidas na barra lateral. Escolha de cada aparelho, guardada no navegador (não vai para o servidor).
const KEY = "discord-lite:collapsed-categories";
const EVENT = "discord-lite:collapsed-categories-changed";

let cache: { raw: string | null; ids: ReadonlySet<string> } = { raw: null, ids: new Set() };

function read(): ReadonlySet<string> {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cache.ids;
  }
  if (raw === cache.raw) return cache.ids;
  let ids = new Set<string>();
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) ids = new Set(parsed.filter((x): x is string => typeof x === "string" && x.length <= 64).slice(0, 200));
  } catch {
    ids = new Set();
  }
  cache = { raw, ids };
  return ids;
}

export function collapsedCategories(): ReadonlySet<string> {
  return read();
}

export function isCollapsed(categoryId: string): boolean {
  return read().has(categoryId);
}

export function setCollapsed(categoryId: string, collapsed: boolean): void {
  const next = new Set(read());
  if (collapsed) next.add(categoryId);
  else next.delete(categoryId);
  const raw = JSON.stringify([...next]);
  try {
    window.localStorage.setItem(KEY, raw);
  } catch {
    // Sem armazenamento: vale só até recarregar.
    cache = { raw: null, ids: next };
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Texto que muda sempre que o conjunto muda (para useSyncExternalStore). */
export function collapsedSnapshot(): string {
  return [...read()].sort().join(",");
}

export function subscribeCollapsed(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
