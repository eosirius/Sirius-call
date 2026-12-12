// Silenciar uma constelação: as mensagens novas dos canais de texto dela não contam como não lidas (sem selo nem número).
// É uma escolha de cada aparelho, guardada no navegador (não vai para o servidor). `until` é o instante em que o silêncio
// acaba, ou 0 para "até eu reativar".

const KEY = "discord-lite:muted-groups";
const EVENT = "discord-lite:muted-groups-changed";

export type MuteMap = Record<string, number>;

export const MUTE_OPTIONS: { label: string; ms: number }[] = [
  { label: "Por 1 hora", ms: 60 * 60 * 1000 },
  { label: "Por 8 horas", ms: 8 * 60 * 60 * 1000 },
  { label: "Por 24 horas", ms: 24 * 60 * 60 * 1000 },
  { label: "Até eu reativar", ms: 0 },
];

let cache: { raw: string | null; map: MuteMap } = { raw: null, map: {} };

function read(): MuteMap {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return cache.map;
  }
  if (raw === cache.raw) return cache.map;
  let map: MuteMap = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") {
      for (const [id, until] of Object.entries(parsed)) if (typeof until === "number" && Number.isFinite(until) && until >= 0) map[id] = until;
    }
  } catch {
    map = {};
  }
  cache = { raw, map };
  return map;
}

/** Quem está silenciada agora (silêncios que já acabaram não contam). */
export function activeMutes(now: number = Date.now()): MuteMap {
  const result: MuteMap = {};
  for (const [id, until] of Object.entries(read())) if (until === 0 || until > now) result[id] = until;
  return result;
}

export function isMuted(groupId: string, now: number = Date.now()): boolean {
  return groupId in activeMutes(now);
}

/** Silencia por `ms` milissegundos (0 = até reativar) ou, com null, reativa. */
export function setMuted(groupId: string, ms: number | null): void {
  const next = { ...activeMutes() };
  if (ms === null) delete next[groupId];
  else next[groupId] = ms === 0 ? 0 : Date.now() + ms;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Sem armazenamento: o silêncio vale só até recarregar.
    cache = { raw: null, map: next };
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Para useSyncExternalStore. */
export function subscribeMutes(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/** O texto de "até quando": "até 14:30" ou "até você reativar". */
export function muteLabel(until: number): string {
  if (until === 0) return "até você reativar";
  const d = new Date(until);
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return until - Date.now() > 20 * 60 * 60 * 1000 ? `até amanhã ${hhmm}` : `até ${hhmm}`;
}

export function mutesSnapshot(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return JSON.stringify(cache.map);
  }
}
