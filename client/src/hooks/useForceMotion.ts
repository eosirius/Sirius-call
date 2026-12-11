import { useCallback, useState } from "react";
import { applyForceMotion, loadForceMotion, saveForceMotion } from "../lib/motion/force";

/** A opção "animar mesmo com o sistema pedindo menos movimento": vale na hora, em todo o app, e fica salva neste navegador. */
export function useForceMotion() {
  const [force, setForce] = useState<boolean>(() => {
    const initial = loadForceMotion();
    applyForceMotion(initial); // antes do primeiro desenho
    return initial;
  });

  const update = useCallback((next: boolean) => {
    setForce(next);
    saveForceMotion(next);
    applyForceMotion(next);
  }, []);

  return [force, update] as const;
}
