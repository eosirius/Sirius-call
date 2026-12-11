import { useMotionReduced } from "../../hooks/useMotionReduced";
import { useSettings } from "../../hooks/useSettings";
import { BACKDROPS, THEMES } from "../../lib/theme/themes";
import ThemePreview from "./ThemePreview";

/** Configurações → Aparência: os três temas, cada um num cartão com prévia e o seu fundo especial. A troca vale na hora, em todo o app. */
export default function AppearanceTab() {
  const { theme, setTheme, backdrop, setBackdrop } = useSettings();
  const motionReduced = useMotionReduced();

  return (
    <section aria-labelledby="theme-title" className="space-y-3">
      <div>
        <h3 id="theme-title" className="text-xs font-semibold uppercase text-gray-400">
          Tema do aplicativo
        </h3>
        <p className="mt-1 text-sm text-gray-300">
          Muda as cores de tudo: menus, salas, chat, chamadas e janelas. Fica salvo neste navegador (ou app) e vale também para a próxima vez que você abrir.
        </p>
      </div>

      {motionReduced && (
        <p className="rounded-lg bg-surface-800 px-3 py-2 text-xs text-gray-300">
          As animações do fundo (meteoros do Azul, gás da Nebulosa) estão paradas: o modo desempenho, a opção de menos movimento ou a configuração do sistema (no Windows, "Mostrar animações") as desligou. As prévias abaixo continuam se mexendo para você ver como ficam.
        </p>
      )}

      <div role="radiogroup" aria-labelledby="theme-title" className="grid gap-3">
        {THEMES.map((t) => {
          const active = t.id === theme;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setTheme(t.id)}
              className={`group w-full rounded-2xl border-2 bg-surface-800 p-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                active ? "border-accent" : "border-transparent hover:border-surface-600"
              }`}
            >
              <ThemePreview theme={t.id} />
              <div className="flex items-start gap-3 px-1.5 pb-1 pt-2.5">
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                    active ? "border-accent bg-accent text-surface-900" : "border-gray-500"
                  }`}
                >
                  {active ? "✓" : ""}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold">{t.name}</span>
                    {active && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent">Selecionado</span>}
                  </span>
                  <span className="block text-sm text-gray-400">{t.description}</span>
                  <span className="mt-0.5 block text-xs text-gray-500">{t.special}</span>
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {theme === "escuro" && (
        <div className="space-y-2 pt-1">
          <h3 id="backdrop-title" className="text-xs font-semibold uppercase text-gray-400">
            Fundo do tema Escuro
          </h3>
          <div role="radiogroup" aria-labelledby="backdrop-title" className="grid grid-cols-2 gap-2">
            {BACKDROPS.map((b) => {
              const active = b.id === backdrop;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setBackdrop(b.id)}
                  className={`rounded-xl border-2 bg-surface-800 p-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                    active ? "border-accent" : "border-transparent hover:border-surface-600"
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {b.name}
                    {active && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent">Selecionado</span>}
                  </span>
                  <span className="block text-xs text-gray-400">{b.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
