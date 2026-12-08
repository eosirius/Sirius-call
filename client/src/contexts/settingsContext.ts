import { createContext } from "react";
import type { DevicePrefs } from "../lib/devices/prefs";
import type { ScreenShareSettings } from "../lib/screenShare/settings";
import type { SoundSettings } from "../lib/sounds/settings";

/** Todas as configurações do usuário em um lugar só, acessíveis de qualquer tela. */
export interface SettingsContextValue {
  screenShare: ScreenShareSettings;
  setScreenShare: (settings: ScreenShareSettings) => void;
  devices: DevicePrefs;
  setDevices: (prefs: DevicePrefs) => void;
  sounds: SoundSettings;
  setSounds: (settings: SoundSettings) => void;
  /** true = os banners de perfil ficam parados (visual estático). */
  reduceBannerMotion: boolean;
  setReduceBannerMotion: (reduce: boolean) => void;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);
