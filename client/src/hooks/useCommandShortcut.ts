import { useEffect } from "react";

/** Ctrl+K (ou Cmd+K no Mac) abre e fecha a paleta de comandos, em qualquer tela do app. */
export function useCommandShortcut(onToggle: () => void) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        // Sem isto o Chrome leva o cursor para a barra de endereço.
        e.preventDefault();
        onToggle();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onToggle]);
}
