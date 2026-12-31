// Ctrl+K: os últimos comandos usados aparecem primeiro na lista (sem digitar nada). Só neste navegador. Puro, fora o armazenamento.
import type { Command } from "./commands";

export const RECENT_COMMANDS_KEY = "discord-lite:command-recents";
export const RECENT_COMMANDS_MAX = 5;
const ID_MAX_CHARS = 120;

/** O que estava guardado: só textos curtos, sem repetir, no máximo `RECENT_COMMANDS_MAX`. */
export function cleanRecents(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || item === "" || item.length > ID_MAX_CHARS || out.includes(item)) continue;
    out.push(item);
    if (out.length >= RECENT_COMMANDS_MAX) break;
  }
  return out;
}

/** A lista depois de usar `id`: ele vai para o começo, sem repetir. */
export function withRecent(list: readonly string[], id: string): string[] {
  if (id === "" || id.length > ID_MAX_CHARS) return [...list];
  return [id, ...list.filter((x) => x !== id)].slice(0, RECENT_COMMANDS_MAX);
}

/** Os comandos recentes que ainda existem e podem ser usados, na ordem de uso (o mais novo primeiro). */
export function recentCommands(commands: readonly Command[], recents: readonly string[]): Command[] {
  const byId = new Map(commands.map((c) => [c.id, c]));
  const out: Command[] = [];
  for (const id of recents) {
    const command = byId.get(id);
    if (command && !command.disabled) out.push(command);
  }
  return out;
}

export function loadRecents(): string[] {
  try {
    return cleanRecents(JSON.parse(window.localStorage.getItem(RECENT_COMMANDS_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function rememberCommand(id: string): void {
  try {
    window.localStorage.setItem(RECENT_COMMANDS_KEY, JSON.stringify(withRecent(loadRecents(), id)));
  } catch {
    // Só uma comodidade.
  }
}
