const STORAGE_KEY = "discord-lite:sound-settings";
export const DEFAULT_SOUND_SETTINGS = { enabled: true, volume: 0.6 };
function clampVolume(value) {
    return typeof value === "number" && Number.isFinite(value)
        ? Math.min(1, Math.max(0, value))
        : DEFAULT_SOUND_SETTINGS.volume;
}
/** Lê as escolhas salvas. Qualquer dado estranho cai de volta no padrão. */
export function loadSoundSettings() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw)
            return DEFAULT_SOUND_SETTINGS;
        const data = JSON.parse(raw);
        if (data && typeof data === "object") {
            const { enabled, volume } = data;
            return {
                enabled: typeof enabled === "boolean" ? enabled : DEFAULT_SOUND_SETTINGS.enabled,
                volume: clampVolume(volume),
            };
        }
    }
    catch {
        // Sem armazenamento ou JSON quebrado: usamos o padrão.
    }
    return DEFAULT_SOUND_SETTINGS;
}
export function saveSoundSettings(settings) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    }
    catch {
        // Sem armazenamento: tudo bem, só não lembramos da escolha.
    }
}
