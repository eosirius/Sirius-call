import { useEffect, useRef } from "react";
import { matchCallShortcut, type CallShortcut } from "../lib/callShortcuts";

/** Liga os atalhos de teclado da chamada. Os gestos novos são lidos a cada tecla (sem religar o ouvinte). */
export function useCallShortcuts(actions: Record<CallShortcut, () => void>): void {
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const hit = matchCallShortcut(e);
      if (!hit) return;
      e.preventDefault();
      latest.current[hit]();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
