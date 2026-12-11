import { useEffect, useMemo, type ReactNode } from "react";
import { SettingsContext, type SettingsContextValue } from "../contexts/settingsContext";
import { useBackdrop } from "../hooks/useBackdrop";
import { useBannerMotion } from "../hooks/useBannerMotion";
import { useForceMotion } from "../hooks/useForceMotion";
import { useDevicePrefs } from "../hooks/useDevicePrefs";
import { useScreenShareSettings } from "../hooks/useScreenShareSettings";
import { useSoundSettings } from "../hooks/useSoundSettings";
import { useTheme } from "../hooks/useTheme";
import { setSoundOutputDevice } from "../lib/sounds/engine";

export default function SettingsProvider({ children }: { children: ReactNode }) {
  const [screenShare, setScreenShare] = useScreenShareSettings();
  const [devices, setDevices] = useDevicePrefs();
  const [sounds, setSounds] = useSoundSettings();
  const [reduceBannerMotion, setReduceBannerMotion] = useBannerMotion();
  const [forceMotion, setForceMotion] = useForceMotion();
  const [theme, setTheme, themeChosen] = useTheme();
  const [backdrop, setBackdrop] = useBackdrop();

  // Os efeitos sonoros saem pelo mesmo fone/caixa escolhido para a chamada.
  useEffect(() => {
    setSoundOutputDevice(devices.audiooutput);
  }, [devices.audiooutput]);

  const value = useMemo<SettingsContextValue>(
    () => ({
      screenShare,
      setScreenShare,
      devices,
      setDevices,
      sounds,
      setSounds,
      reduceBannerMotion,
      setReduceBannerMotion,
      forceMotion,
      setForceMotion,
      theme,
      setTheme,
      themeChosen,
      backdrop,
      setBackdrop,
    }),
    [screenShare, setScreenShare, devices, setDevices, sounds, setSounds, reduceBannerMotion, setReduceBannerMotion, forceMotion, setForceMotion, theme, setTheme, themeChosen, backdrop, setBackdrop]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
