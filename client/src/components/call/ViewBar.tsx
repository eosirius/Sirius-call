import { BANDWIDTH_LABEL, nextBandwidth, setCallView, setPinned, useCallView } from "../../lib/call/view";
import { DataSaverIcon, LayoutGridIcon, LayoutSpeakerIcon } from "../icons";

const BTN = "flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

/** A barrinha acima das câmeras: layout (grade ou orador) e economia de dados. `compact`: só ícones (painel estreito). */
export default function ViewBar({ compact = false, showLayout = true }: { compact?: boolean; showLayout?: boolean }) {
  const { layout, bandwidth } = useCallView();
  const data = BANDWIDTH_LABEL[bandwidth];
  return (
    <div className="flex shrink-0 items-center justify-end gap-1 px-2 pt-1 sm:px-4">
      {showLayout && (
        <div role="group" aria-label="Layout da chamada" className="flex items-center rounded-lg bg-surface-800/80 p-0.5">
          <button
            type="button"
            onClick={() => {
              setCallView({ layout: "grid" });
              setPinned(null);
            }}
            aria-pressed={layout === "grid"}
            title="Grade: todo mundo do mesmo tamanho"
            className={`${BTN} ${layout === "grid" ? "bg-accent text-surface-900" : "text-gray-300 hover:bg-surface-700 hover:text-ink"}`}
          >
            <LayoutGridIcon className="h-4 w-4" />
            {!compact && "Grade"}
          </button>
          <button
            type="button"
            onClick={() => setCallView({ layout: "speaker" })}
            aria-pressed={layout === "speaker"}
            title="Orador: quem fala (ou a pessoa fixada) em destaque"
            className={`${BTN} ${layout === "speaker" ? "bg-accent text-surface-900" : "text-gray-300 hover:bg-surface-700 hover:text-ink"}`}
          >
            <LayoutSpeakerIcon className="h-4 w-4" />
            {!compact && "Orador"}
          </button>
        </div>
      )}
      <button
        type="button"
        onClick={() => setCallView({ bandwidth: nextBandwidth(bandwidth) })}
        title={`${data.title}. ${data.hint} Clique para trocar.`}
        aria-label={`${data.title}. Clique para trocar.`}
        className={`${BTN} ${bandwidth === "normal" ? "bg-surface-800/80 text-gray-300 hover:bg-surface-700 hover:text-ink" : "bg-accent/20 text-accent hover:bg-accent/30"}`}
      >
        <DataSaverIcon className="h-4 w-4" />
        {!compact && (bandwidth === "normal" ? "Dados" : bandwidth === "saver" ? "Economia" : "Só áudio")}
      </button>
    </div>
  );
}
