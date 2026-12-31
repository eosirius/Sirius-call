import { useEffect } from "react";

/** Quem está digitando num campo (ou editando texto) não dispara atalhos de uma tecla só. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** Shift+? (a tecla "?") abre a ajuda de atalhos, desde que ninguém esteja digitando. Ctrl/Cmd/Alt+? não contam. */
export function useShortcutsHelpKey(onOpen: () => void) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      onOpen();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onOpen]);
}
