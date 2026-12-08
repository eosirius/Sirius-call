const STORAGE_KEY = "discord-lite:sound-settings";

/** Escolhas dos efeitos sonoros (entrar, sair, mutar, compartilhar). */
export interface SoundSettings {
  enabled: boolean;
  /** Volume dos efeitos, de 0 a 1 (só dos efeitos; não mexe no volume da chamada). */
  volume: number;
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = { enabled: true, volume: 0.6 };

function clampVolume(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : DEFAULT_SOUND_SETTINGS.volume;
}

/** Lê as escolhas salvas. Qualquer dado estranho cai de volta no padrão. */
export function loadSoundSettings(): SoundSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SOUND_SETTINGS;
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === "object") {
      const { enabled, volume } = data as Record<string, unknown>;
      return {
        enabled: typeof enabled === "boolean" ? enabled : DEFAULT_SOUND_SETTINGS.enabled,
        volume: clampVolume(volume),
      };
    }
  } catch {
    // Sem armazenamento ou JSON quebrado: usamos o padrão.
  }
  return DEFAULT_SOUND_SETTINGS;
}

export function saveSoundSettings(settings: SoundSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Sem armazenamento: tudo bem, só não lembramos da escolha.
  }
}
