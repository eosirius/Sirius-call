const STORAGE_KEY = "discord-lite:sound-settings";

/** O pacote de sons: Espacial (padrão, sinos de cristal), Suave, Grave, Retrô, Minimalista ou Nenhum. */
export type SoundProfile = "default" | "soft" | "deep" | "retro" | "minimal" | "none";

export const SOUND_PROFILES: { id: SoundProfile; name: string; description: string }[] = [
  { id: "default", name: "Espacial", description: "Sinos de cristal, claros e brilhantes, com um eco curtinho. É o som do Sirius-call." },
  { id: "soft", name: "Suave e discreto", description: "Bem baixinho, curto e sem eco: quase um toque. Ótimo para não chamar atenção." },
  { id: "deep", name: "Grave", description: "Mais graves e redondos, com o corpo de uma nota baixa. Soma bem com fones e caixas de som." },
  { id: "retro", name: "Retrô", description: "Bips de videogame antigo (8 bits): secos, rápidos e divertidos." },
  { id: "minimal", name: "Minimalista", description: "Só um toquinho curto por evento, sem melodia. Avisa e sai da frente." },
  { id: "none", name: "Nenhum", description: "Silêncio: nenhum efeito e nenhum som de notificação, mesmo com eles ligados." },
];

/** Escolhas dos efeitos sonoros (entrar, sair, mutar, compartilhar) e do som de notificação. */
export interface SoundSettings {
  enabled: boolean;
  /** Volume dos efeitos, de 0 a 1 (só dos efeitos; não mexe no volume da chamada). */
  volume: number;
  /** O jeito dos efeitos (e também do som de notificação). */
  profile: SoundProfile;
  /** Som de notificação (mensagem nova, pedido de amizade). Começa DESLIGADO: só toca se a pessoa ligar. */
  notify: boolean;
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = { enabled: true, volume: 0.6, profile: "default", notify: false };

function clampVolume(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value))
    : DEFAULT_SOUND_SETTINGS.volume;
}

function asProfile(value: unknown): SoundProfile {
  return value === "soft" || value === "deep" || value === "default" || value === "retro" || value === "minimal" || value === "none" ? value : DEFAULT_SOUND_SETTINGS.profile;
}

/** Lê as escolhas salvas. Qualquer dado estranho cai de volta no padrão. */
export function loadSoundSettings(): SoundSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SOUND_SETTINGS;
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === "object") {
      const { enabled, volume, profile, notify } = data as Record<string, unknown>;
      return {
        enabled: typeof enabled === "boolean" ? enabled : DEFAULT_SOUND_SETTINGS.enabled,
        volume: clampVolume(volume),
        profile: asProfile(profile),
        notify: typeof notify === "boolean" ? notify : DEFAULT_SOUND_SETTINGS.notify,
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
