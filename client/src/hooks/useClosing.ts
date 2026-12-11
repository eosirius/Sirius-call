import { useCallback, useEffect, useRef, useState } from "react";
import { EXIT_MS, uiMotionEnabled } from "../lib/motion/ui";

/**
 * Para janelas que se fecham sozinhas (Esc, ×, clique fora): `close` toca a animação de saída e só depois chama `onClose`
 * (que desmonta a janela). `state` vai no `data-state` do elemento animado. Com as animações paradas, fecha na hora.
 */
export function useClosing(onClose: () => void, ms = EXIT_MS) {
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const latest = useRef(onClose);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    latest.current = onClose;
  }, [onClose]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const close = useCallback(() => {
    if (closingRef.current) return; // clique duplo ou Esc + ×: fecha uma vez só
    if (!uiMotionEnabled()) {
      latest.current();
      return;
    }
    closingRef.current = true;
    setClosing(true);
    timer.current = setTimeout(() => latest.current(), ms);
  }, [ms]);

  return { close, state: closing ? ("closed" as const) : ("open" as const) };
}
