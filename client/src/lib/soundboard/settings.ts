import { useSyncExternalStore } from "react";

// Escolhas do soundboard (só neste navegador): ouvir os efeitos dos outros e o volume. Chave com o prefixo de sempre.
const KEY = "discord-lite:soundboard";

export interface BoardSettings {
  /** Ouvir os efeitos que os outros tocam (os seus você sempre ouve, se não estiver ensurdecido). */
  listen: boolean;
  /** 0 a 1. */
  volume: number;
}

export const DEFAULT_BOARD_SETTINGS: BoardSettings = { listen: true, volume: 0.7 };

const clampVolume = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, Math.round(v * 100) / 100)) : DEFAULT_BOARD_SETTINGS.volume);

export function loadBoardSettings(): BoardSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_BOARD_SETTINGS;
    const data: unknown = JSON.parse(raw);
    if (typeof data === "object" && data !== null) {
      const { listen, volume } = data as Record<string, unknown>;
      return { listen: typeof listen === "boolean" ? listen : DEFAULT_BOARD_SETTINGS.listen, volume: clampVolume(volume) };
    }
  } catch {
    // Sem armazenamento ou JSON quebrado: padrão.
  }
  return DEFAULT_BOARD_SETTINGS;
}

let current: BoardSettings = loadBoardSettings();
const listeners = new Set<() => void>();

export function getBoardSettings(): BoardSettings {
  return current;
}

export function setBoardSettings(patch: Partial<BoardSettings>): void {
  current = { listen: patch.listen ?? current.listen, volume: patch.volume === undefined ? current.volume : clampVolume(patch.volume) };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Sem armazenamento: só não lembramos.
  }
  listeners.forEach((l) => l());
}

export function useBoardSettings(): BoardSettings {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getBoardSettings
  );
}
