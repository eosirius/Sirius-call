import { useEffect, useId, type ReactNode } from "react";
import { useClosing } from "../hooks/useClosing";

interface ModalProps {
  title: string;
  /** Largura: "sm" para formulários curtos, "md" para listas, "lg" para grades. */
  size?: "sm" | "md" | "lg";
  onClose: () => void;
  children: ReactNode;
}

/** Janelinha por cima da tela. Fecha com Esc, com o × ou clicando fora dela, com fade e zoom suaves na entrada e na saída. */
export default function Modal({ title, size = "sm", onClose, children }: ModalProps) {
  const titleId = useId();
  const { close, state } = useClosing(onClose);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [close]);

  return (
    <div data-state={state} className="ui-backdrop fixed inset-0 z-50 flex items-center justify-center bg-surface-900/75 p-4" onClick={close}>
      <div
        data-state={state}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={`ui-dialog max-h-[90vh] w-full overflow-y-auto panel rounded-2xl bg-surface-700 ${size === "lg" ? "max-w-3xl" : size === "md" ? "max-w-md" : "max-w-sm"}`}
      >
        <header className="flex items-center justify-between border-b border-surface-600 px-4 py-3">
          <h2 id={titleId} className="font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={close}
            aria-label="Fechar"
            className="rounded px-2 text-2xl leading-none text-gray-400 transition hover:text-white"
          >
            ×
          </button>
        </header>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}
