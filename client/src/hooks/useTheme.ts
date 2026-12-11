import { useCallback, useEffect, useState } from "react";
import { applyTheme, hasChosenTheme, loadTheme, saveTheme, THEME_CHOSEN_KEY, THEME_STORAGE_KEY, type ThemeId } from "../lib/theme/themes";

/** O tema do app: vale na hora em todas as telas, fica salvo neste navegador e acompanha as outras abas abertas. */
export function useTheme() {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    const initial = loadTheme();
    applyTheme(initial); // antes do primeiro desenho, para não piscar o tema errado
    return initial;
  });

  // false = ainda não passou pela tela de escolha do tema (o App mostra ela antes de qualquer outra).
  const [chosen, setChosen] = useState(hasChosenTheme);

  const setTheme = useCallback((next: ThemeId) => {
    setThemeState(next);
    setChosen(true);
    saveTheme(next);
    applyTheme(next, true);
  }, []);

  // Outra aba (ou a janela do app desktop) trocou o tema: acompanha.
  useEffect(() => {
    function handleStorage(e: StorageEvent) {
      if (e.key !== THEME_STORAGE_KEY && e.key !== THEME_CHOSEN_KEY && e.key !== null) return;
      const next = loadTheme();
      setThemeState(next);
      setChosen(hasChosenTheme());
      applyTheme(next, true);
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  return [theme, setTheme, chosen] as const;
}
