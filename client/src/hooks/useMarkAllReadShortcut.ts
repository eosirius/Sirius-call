import { useEffect, useRef } from "react";
import { isMarkAllReadKey } from "../lib/chat/markAllRead";

/** Shift+Esc marca tudo como lido. Com uma janela aberta por cima, não faz nada (o Esc dela é que manda). */
export function useMarkAllReadShortcut(onMarkAll: () => void): void {
  const latest = useRef(onMarkAll);
  latest.current = onMarkAll;
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!isMarkAllReadKey(e)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      latest.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
