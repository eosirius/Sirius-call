import { useEffect, useState } from "react";
import { EXIT_MS, uiMotionEnabled } from "../lib/motion/ui";

/**
 * Para elementos que o PAI abre e fecha (menu, painel lateral): continua "presente" por um instante depois de `show` virar
 * false, para a animação de saída tocar. `state` vai no `data-state` do elemento animado.
 */
export function usePresent(show: boolean, ms = EXIT_MS) {
  const [present, setPresent] = useState(show);

  useEffect(() => {
    if (show) {
      setPresent(true);
      return;
    }
    if (!uiMotionEnabled()) {
      setPresent(false);
      return;
    }
    const timer = setTimeout(() => setPresent(false), ms);
    return () => clearTimeout(timer);
  }, [show, ms]);

  return { present: show || present, state: show ? ("open" as const) : ("closed" as const) };
}
