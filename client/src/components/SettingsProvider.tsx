import { useEffect, useMemo, type ReactNode } from "react";
import { SettingsContext, type SettingsContextValue } from "../contexts/settingsContext";
import { useDevicePrefs } from "../hooks/useDevicePrefs";
import { useScreenShareSettings } from "../hooks/useScreenShareSettings";
import { useSoundSettings } from "../hooks/useSoundSettings";
import { setSoundOutputDevice } from "../lib/sounds/engine";

export default function SettingsProvider({ children }: { children: ReactNode }) {
  const [screenShare, setScreenShare] = useScreenShareSettings();
  const [devices, setDevices] = useDevicePrefs();
  const [sounds, setSounds] = useSoundSettings();

  // Os efeitos sonoros saem pelo mesmo fone/caixa escolhido para a chamada.
  useEffect(() => {
    setSoundOutputDevice(devices.audiooutput);
  }, [devices.audiooutput]);

  const value = useMemo<SettingsContextValue>(
    () => ({ screenShare, setScreenShare, devices, setDevices, sounds, setSounds }),
    [screenShare, setScreenShare, devices, setDevices, sounds, setSounds]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
