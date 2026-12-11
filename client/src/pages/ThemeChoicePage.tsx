import { useState } from "react";
import Logo from "../components/Logo";
import ThemePreview from "../components/settings/ThemePreview";
import { useSettings } from "../hooks/useSettings";
import { THEMES, type ThemeId } from "../lib/theme/themes";

/**
 * A primeira tela do app: a pessoa escolhe o tema antes de entrar (ou criar conta). Só aparece uma vez por navegador
 * ou app; depois a troca fica em Configurações → Aparência. Cada cartão mostra o tema e o seu fundo especial.
 */
export default function ThemeChoicePage() {
  const { setTheme } = useSettings();
  const [selected, setSelected] = useState<ThemeId | null>(null);

  return (
    <main className="h-full overflow-y-auto p-4">
      <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col items-center justify-center gap-5 py-4">
        <h1 className="flex justify-center">
          <Logo size="lg" />
        </h1>
        <div className="text-center">
          <h2 className="text-xl font-semibold">Escolha o seu tema</h2>
          <p className="mt-1 text-sm text-gray-400">Cada um tem as suas cores e o seu fundo especial. Você pode trocar quando quiser em Configurações.</p>
        </div>

        <div role="radiogroup" aria-label="Tema do aplicativo" className="grid w-full gap-3 sm:grid-cols-3">
          {THEMES.map((t) => {
            const active = t.id === selected;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setSelected(t.id)}
                className={`panel w-full rounded-2xl border-2 bg-surface-800/85 p-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                  active ? "border-accent" : "border-transparent hover:border-surface-600"
                }`}
              >
                <ThemePreview theme={t.id} />
                <span className="flex items-start gap-3 px-1.5 pb-1 pt-2.5">
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                      active ? "border-accent bg-accent text-surface-900" : "border-gray-500"
                    }`}
                  >
                    {active ? "✓" : ""}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t.name}</span>
                    <span className="block text-sm text-gray-400">{t.description}</span>
                    <span className="mt-0.5 block text-xs text-gray-500">{t.special}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={selected === null}
          onClick={() => selected && setTheme(selected)}
          className="w-full max-w-xs rounded bg-accent px-4 py-2.5 font-semibold text-surface-900 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-40"
        >
          {selected === null ? "Escolha um tema" : "Continuar"}
        </button>
      </div>
    </main>
  );
}
