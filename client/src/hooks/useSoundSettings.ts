import { useCallback, useState } from "react";
import { applySoundSettings } from "../lib/sounds/engine";
import { loadSoundSettings, saveSoundSettings, type SoundSettings } from "../lib/sounds/settings";

/** Guarda as escolhas dos efeitos sonoros e avisa o motor de som na hora. */
export function useSoundSettings() {
  const [settings, setSettings] = useState<SoundSettings>(loadSoundSettings);

  const update = useCallback((next: SoundSettings) => {
    setSettings(next);
    saveSoundSettings(next);
    applySoundSettings(next);
  }, []);

  return [settings, update] as const;
}
