import { useFirstRun } from "../../hooks/useFirstRun";
import { TutorialIcon } from "../icons";
import GetAppSection from "../app/GetAppSection";

/** Configurações → Aplicativo: instalar no Android ou baixar o app de computador, e rever o tutorial. */
export default function AppTab() {
  const firstRun = useFirstRun();
  return (
    <div className="space-y-6">
      <GetAppSection variant="full" />
      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase text-gray-400">Tutorial</h3>
        <p className="text-sm text-gray-300">Quer rever as dicas de primeiro uso?</p>
        <button
          type="button"
          onClick={firstRun.restart}
          className="inline-flex items-center gap-2 rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent"
        >
          <TutorialIcon className="h-4 w-4" />
          Rever o tutorial
        </button>
      </section>
    </div>
  );
}
