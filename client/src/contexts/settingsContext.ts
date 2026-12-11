import { createContext } from "react";
import type { DevicePrefs } from "../lib/devices/prefs";
import type { BackdropId, ThemeId } from "../lib/theme/themes";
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
  /** true = animar mesmo quando o sistema pede menos movimento (só ignora a preferência do sistema; "reduzir animações" do app e o modo desempenho continuam valendo). */
  forceMotion: boolean;
  setForceMotion: (force: boolean) => void;
  /** O tema visual do app (cores de tudo). Vale na hora e fica salvo neste navegador. */
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  /** false = a pessoa ainda não escolheu o tema (a tela de escolha vem antes de tudo). `setTheme` marca como escolhido. */
  themeChosen: boolean;
  /** O fundo do tema Escuro (buraco negro ou Via Láctea). Azul e Nebulosa têm um fundo fixo cada. */
  backdrop: BackdropId;
  setBackdrop: (backdrop: BackdropId) => void;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);
