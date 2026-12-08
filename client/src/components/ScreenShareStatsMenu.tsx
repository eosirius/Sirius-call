import { useEffect, useRef, useState } from "react";
import { useScreenShareStats } from "../hooks/useScreenShareStats";
import EncoderDiagnostics from "./EncoderDiagnostics";
import { ActivityIcon } from "./icons";

interface ScreenShareStatsMenuProps {
  /** Abre a janela de Configurações na aba de compartilhamento de tela. */
  onOpenQualitySettings: () => void;
}

// Botão que aparece ao lado do compartilhar tela enquanto você transmite:
// mostra o painel "Ao vivo" com o que o codificador está fazendo.
// A escolha de qualidade e codec fica só nas Configurações.
export default function ScreenShareStatsMenu({ onOpenQualitySettings }: ScreenShareStatsMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Só consulta o codificador com o menu aberto (este componente só existe durante a transmissão).
  const stats = useScreenShareStats(open);

  // Fecha ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!open) return;

    function handlePointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Estatísticas da transmissão"
        title="Estatísticas da transmissão"
        className={`flex h-8 w-8 items-center justify-center rounded-full transition ${
          open ? "bg-accent text-surface-900" : "bg-surface-600 text-gray-200 hover:bg-surface-700"
        }`}
      >
        <ActivityIcon className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute bottom-full left-1/2 z-40 mb-3 w-72 max-w-[calc(100vw-1rem)] -translate-x-1/2 space-y-3 rounded-lg bg-surface-900 p-3 text-sm shadow-xl ring-1 ring-black/40">
          <h3 className="text-xs font-semibold uppercase text-gray-300">Transmissão ao vivo</h3>
          <EncoderDiagnostics state={stats} />
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenQualitySettings();
            }}
            className="w-full rounded bg-surface-600 px-3 py-1.5 text-xs transition hover:bg-surface-700"
          >
            Alterar qualidade e codec
          </button>
        </div>
      )}
    </div>
  );
}
