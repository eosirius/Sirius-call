import { useCallback, useEffect, useState } from "react";
import { BACKDROP_STORAGE_KEY, loadBackdrop, saveBackdrop, type BackdropId } from "../lib/theme/themes";

/** O fundo do tema Escuro (buraco negro ou Via Láctea): fica salvo neste navegador e acompanha as outras abas. */
export function useBackdrop() {
  const [backdrop, setBackdropState] = useState<BackdropId>(loadBackdrop);

  const setBackdrop = useCallback((next: BackdropId) => {
    setBackdropState(next);
    saveBackdrop(next);
  }, []);

  useEffect(() => {
    function handleStorage(e: StorageEvent) {
      if (e.key === BACKDROP_STORAGE_KEY || e.key === null) setBackdropState(loadBackdrop());
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  return [backdrop, setBackdrop] as const;
}
