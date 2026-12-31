// Ausente automático: sem mexer no app por um tempo, o status vira "Ausente" sozinho e volta a "Disponível" quando a pessoa volta.
// Só mexe em quem está Disponível (o servidor nunca passa por cima de Não perturbar, Invisível ou um Ausente escolhido).
// A hora da última atividade fica no armazenamento do navegador, para várias abas não se contradizerem.

export const AUTO_AWAY_AFTER_MS = 10 * 60 * 1000;
const ENABLED_KEY = "discord-lite:auto-away";
const ACTIVITY_KEY = "discord-lite:last-activity";
const ENABLED_EVENT = "discord-lite:auto-away-changed";

/** Ligado por padrão. */
export function isAutoAwayEnabled(): boolean {
  try {
    return window.localStorage.getItem(ENABLED_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setAutoAwayEnabled(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(ENABLED_KEY);
    else window.localStorage.setItem(ENABLED_KEY, "off");
  } catch {
    // Sem armazenamento: vale só até recarregar (o padrão volta a ligado).
  }
  window.dispatchEvent(new Event(ENABLED_EVENT));
}

export function subscribeAutoAway(listener: () => void): () => void {
  window.addEventListener(ENABLED_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(ENABLED_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/** Anota agora como o último momento de atividade (todas as abas leem este valor). */
export function noteActivity(now: number = Date.now()): void {
  try {
    window.localStorage.setItem(ACTIVITY_KEY, String(now));
  } catch {
    // Sem armazenamento: cada aba usa só a própria hora.
  }
}

/** O último momento de atividade em qualquer aba (ms), ou `fallback` se nunca anotado. */
export function lastActivity(fallback: number): number {
  try {
    const raw = window.localStorage.getItem(ACTIVITY_KEY);
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) ? Math.max(value, fallback) : fallback;
  } catch {
    return fallback;
  }
}

/** Passou tempo demais sem atividade? (puro, para teste) */
export function isIdle(now: number, lastSeen: number, after: number = AUTO_AWAY_AFTER_MS): boolean {
  return now - lastSeen >= after;
}
