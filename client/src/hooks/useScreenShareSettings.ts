import { useCallback, useState } from "react";
import {
  loadScreenShareSettings,
  saveScreenShareSettings,
  type ScreenShareSettings,
} from "../lib/screenShare/settings";

/** Guarda a qualidade e o codec escolhidos, lembrando da escolha entre visitas. */
export function useScreenShareSettings() {
  const [settings, setSettings] = useState<ScreenShareSettings>(loadScreenShareSettings);

  const update = useCallback((next: ScreenShareSettings) => {
    setSettings(next);
    saveScreenShareSettings(next);
  }, []);

  return [settings, update] as const;
}
