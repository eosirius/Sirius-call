import { useSettings } from "../../hooks/useSettings";
import { BACKDROPS, BASIC_THEMES, isBasicTheme, THEMES } from "../../lib/theme/themes";
import AccessibilitySection from "./AccessibilitySection";
import DensitySection from "./DensitySection";
import SendKeySection from "./SendKeySection";
import ThemePreview from "./ThemePreview";

/**
 * Configurações → Temas: os três temas principais (cada um num cartão com prévia e o seu fundo especial) e, separados, as "Cores
 * básicas" (Preto, Branco, Azul e Rosa: só cor, sem fundo desenhado). As básicas só existem aqui dentro do app: a tela de
 * escolha antes do login mostra apenas os três principais. A troca vale na hora, em todo o app.
 */
export default function AppearanceTab() {
  const { theme, setTheme, backdrop, setBackdrop, forceMotion, setForceMotion, reduceBannerMotion } = useSettings();

  return (
    <>
    <section aria-labelledby="theme-title" className="space-y-3">
      <div>
        <h3 id="theme-title" className="text-xs font-semibold uppercase text-gray-400">
          Temas principais
        </h3>
        <p className="mt-1 text-sm text-gray-300">
          Muda as cores de tudo: menus, salas, chat, chamadas e janelas. Fica salvo neste navegador (ou app) e vale também para a próxima vez que você abrir.
        </p>
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded border border-surface-600 px-2 py-2 hover:bg-surface-600">
        <input type="checkbox" className="mt-1" checked={forceMotion} onChange={(e) => setForceMotion(e.target.checked)} />
        <span>
          Animar mesmo com o sistema pedindo menos movimento
          <span className="block text-xs text-gray-400">
            Se o seu computador tem as animações desligadas (comum em máquina virtual e área de trabalho remota), o fundo, os banners e as molduras ficam parados. Ligando
            isto, o Sirius-call ignora só essa preferência do sistema.
            {reduceBannerMotion && " A opção \"Reduzir animações dos banners\" está ligada em Configurações > Perfil e continua valendo."}
          </span>
        </span>
      </label>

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

      <div className="space-y-2 pt-2">
        <div>
          <h3 id="basic-title" className="text-xs font-semibold uppercase text-gray-400">
            Cores básicas
          </h3>
          <p className="mt-1 text-sm text-gray-300">
            Só cor, sem fundo desenhado: um visual simples e limpo. Valem apenas aqui dentro do app e não aparecem na tela de escolha do começo.
          </p>
        </div>
        <div role="radiogroup" aria-labelledby="basic-title" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {BASIC_THEMES.map((t) => {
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
                <ThemePreview theme={t.id} compact />
                <span className="flex items-center gap-2 px-1.5 pb-1 pt-2">
                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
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
                    <span className="block text-xs text-gray-400">{t.description}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {isBasicTheme(theme) && <p className="text-xs text-gray-400">Você está com uma cor básica. Escolha um dos temas principais acima para voltar ao fundo desenhado.</p>}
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
    <DensitySection />
    <SendKeySection />
    <AccessibilitySection />
    </>
  );
}
