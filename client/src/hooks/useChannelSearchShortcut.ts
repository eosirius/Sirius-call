import { useEffect, useRef } from "react";
import { isChannelSearchKey } from "../lib/search/inChannel";

/** Ctrl+Shift+F abre a busca só neste canal. Com uma janela aberta por cima (que não seja a própria busca), não faz nada. */
export function useChannelSearchShortcut(onSearch: () => void): void {
  const latest = useRef(onSearch);
  latest.current = onSearch;
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!isChannelSearchKey(e)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      // Sem isto o Chrome abre o "buscar na página" dele ou o do Firefox.
      e.preventDefault();
      latest.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
