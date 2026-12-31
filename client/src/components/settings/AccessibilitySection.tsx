import { useA11y } from "../../hooks/useA11y";
import { TEXT_SIZES } from "../../lib/a11y";

const row = "flex cursor-pointer items-start gap-3 rounded border border-surface-600 px-2 py-2 hover:bg-surface-600";

/** Configurações → Temas: alto contraste, texto mais fácil de ler e tamanho do texto. Vale em qualquer tema. */
export default function AccessibilitySection() {
  const [prefs, update] = useA11y();
  return (
    <section aria-labelledby="a11y-title" className="space-y-2 pt-5">
      <div>
        <h3 id="a11y-title" className="text-xs font-semibold uppercase text-gray-400">
          Acessibilidade
        </h3>
        <p className="mt-1 text-sm text-gray-300">Ajustes para enxergar e ler melhor. Valem em qualquer tema e só neste navegador (ou app).</p>
      </div>

      <label className={row}>
        <input type="checkbox" className="mt-1" checked={prefs.highContrast} onChange={(e) => update({ highContrast: e.target.checked })} />
        <span>
          Alto contraste
          <span className="block text-xs text-gray-400">Textos secundários e bordas ficam bem mais fortes e o foco do teclado vira um contorno grosso. Segue o pedido do sistema, até você escolher aqui.</span>
        </span>
      </label>

      <label className={row}>
        <input type="checkbox" className="mt-1" checked={prefs.legibleText} onChange={(e) => update({ legibleText: e.target.checked })} />
        <span>
          Texto mais fácil de ler
          <span className="block text-xs text-gray-400">
            Mais espaço entre letras, palavras e linhas, e uma fonte de letras bem distintas (Atkinson Hyperlegible, Lexend ou OpenDyslexic se estiverem instaladas; senão Verdana).
            Ajuda quem tem dislexia ou cansa a vista com facilidade.
          </span>
        </span>
      </label>

      <div role="radiogroup" aria-label="Tamanho do texto" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {TEXT_SIZES.map((s) => {
          const active = s.id === prefs.textSize;
          return (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => update({ textSize: s.id })}
              className={`rounded-xl border-2 bg-surface-800 p-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${active ? "border-accent" : "border-transparent hover:border-surface-600"}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                {s.name}
                {active && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent">Selecionado</span>}
              </span>
              <span className="block text-xs text-gray-400">{s.description}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
