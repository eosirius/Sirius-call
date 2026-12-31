import { useDensity } from "../../hooks/useDensity";
import { DENSITY_OPTIONS } from "../../lib/density";

/** Configurações → Temas: o quanto as mensagens do chat ocupam (confortável ou compacto). */
export default function DensitySection() {
  const [density, setDensity] = useDensity();
  return (
    <section aria-labelledby="density-title" className="space-y-2 pt-5">
      <div>
        <h3 id="density-title" className="text-xs font-semibold uppercase text-gray-400">
          Mensagens do chat
        </h3>
        <p className="mt-1 text-sm text-gray-300">Escolha quanto espaço cada mensagem ocupa. Vale só neste navegador (ou app).</p>
      </div>
      <div role="radiogroup" aria-labelledby="density-title" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {DENSITY_OPTIONS.map((o) => {
          const active = o.id === density;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setDensity(o.id)}
              className={`rounded-xl border-2 bg-surface-800 p-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${active ? "border-accent" : "border-transparent hover:border-surface-600"}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                {o.name}
                {active && <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[11px] font-semibold text-accent">Selecionado</span>}
              </span>
              <span className="block text-xs text-gray-400">{o.description}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
