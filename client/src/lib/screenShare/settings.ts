import {
  DEFAULT_SCREEN_SHARE_PRESET_ID,
  SCREEN_SHARE_PRESETS,
  SELECTABLE_CODECS,
  type ScreenShareCodec,
  type ScreenSharePreset,
  type ScreenSharePresetId,
} from "./presets";

const STORAGE_KEY = "discord-lite:screen-share-settings";

/** O que o usuário escolhe no menu de qualidade. */
export interface ScreenShareSettings {
  presetId: ScreenSharePresetId;
  codec: ScreenShareCodec;
}

export const DEFAULT_SCREEN_SHARE_SETTINGS: ScreenShareSettings = {
  presetId: DEFAULT_SCREEN_SHARE_PRESET_ID,
  codec: "vp8",
};

function isPresetId(value: unknown): value is ScreenSharePresetId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SCREEN_SHARE_PRESETS, value);
}

function isCodec(value: unknown): value is ScreenShareCodec {
  return SELECTABLE_CODECS.some((codec) => codec.id === value);
}

/** Lê as escolhas salvas. Qualquer dado estranho cai de volta no padrão. */
export function loadScreenShareSettings(): ScreenShareSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SCREEN_SHARE_SETTINGS;
    const data: unknown = JSON.parse(raw);
    if (data && typeof data === "object") {
      const { presetId, codec } = data as Record<string, unknown>;
      return {
        presetId: isPresetId(presetId) ? presetId : DEFAULT_SCREEN_SHARE_SETTINGS.presetId,
        codec: isCodec(codec) ? codec : DEFAULT_SCREEN_SHARE_SETTINGS.codec,
      };
    }
  } catch {
    // Sem armazenamento ou JSON quebrado: usamos o padrão.
  }
  return DEFAULT_SCREEN_SHARE_SETTINGS;
}

export function saveScreenShareSettings(settings: ScreenShareSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Sem armazenamento: tudo bem, só não lembramos da escolha.
  }
}

/** Junta o preset escolhido com o codec escolhido, pronto para virar opções do LiveKit. */
export function resolvePreset(settings: ScreenShareSettings): ScreenSharePreset {
  return { ...SCREEN_SHARE_PRESETS[settings.presetId], codec: settings.codec };
}
