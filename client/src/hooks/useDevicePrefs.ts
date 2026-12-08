import { useCallback, useState } from "react";
import { loadDevicePrefs, saveDevicePrefs, type DevicePrefs } from "../lib/devices/prefs";

/** Guarda as escolhas de microfone, saída de som, câmera e processamento, lembrando entre visitas. */
export function useDevicePrefs() {
  const [prefs, setPrefs] = useState<DevicePrefs>(loadDevicePrefs);

  const update = useCallback((next: DevicePrefs) => {
    setPrefs(next);
    saveDevicePrefs(next);
  }, []);

  return [prefs, update] as const;
}
