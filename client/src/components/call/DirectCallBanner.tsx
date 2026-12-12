import { useState } from "react";
import { usePresent } from "../../hooks/usePresent";
import type { DirectCallView } from "../../lib/api";
import Avatar from "../Avatar";

interface DirectCallBannerProps {
  call: DirectCallView | null;
  onAnswer: (accept: boolean) => Promise<void>;
  onHangup: () => Promise<void>;
}

/** O aviso no alto da tela enquanto uma ligação toca: "Fulano está te ligando" (Atender / Recusar) ou "Chamando Fulano..." (Cancelar). */
export default function DirectCallBanner({ call, onAnswer, onHangup }: DirectCallBannerProps) {
  const ringing = call?.state === "ringing";
  const { present, state } = usePresent(ringing);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<DirectCallView | null>(null);
  // Durante a animação de saída a ligação já é null: mostra a última para o aviso não "piscar" vazio.
  if (call && last?.id !== call.id) setLast(call);
  const shown = call ?? last;
  if (!present || !shown) return null;

  const incoming = shown.role === "callee";
  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir.");
    }
  }

  return (
    <div
      role={incoming ? "alertdialog" : "status"}
      aria-label={incoming ? `${shown.peer.name} está te ligando` : `Chamando ${shown.peer.name}`}
      data-state={state}
      className="ui-pop fixed inset-x-0 top-4 z-[70] mx-auto flex w-[min(92vw,24rem)] items-center gap-3 rounded-2xl bg-surface-700 p-3 panel shadow-lg"
    >
      <Avatar avatar={shown.peer.avatar} name={shown.peer.name} frame={shown.peer.frame} className="h-11 w-11 shrink-0 text-base" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{shown.peer.name}</p>
        <p className="truncate text-xs text-gray-300">{incoming ? "está te ligando..." : "Chamando..."}</p>
        {error && (
          <p role="alert" className="mt-0.5 text-xs text-red-400">
            {error}
          </p>
        )}
      </div>
      {incoming ? (
        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            onClick={() => void run(() => onAnswer(false))}
            className="rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium text-ink outline-none transition hover:bg-surface-500 focus-visible:ring-2 focus-visible:ring-accent"
          >
            Recusar
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => void run(() => onAnswer(true))}
            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
          >
            Atender
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void run(onHangup)}
          className="shrink-0 rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium text-ink outline-none transition hover:bg-surface-500 focus-visible:ring-2 focus-visible:ring-accent"
        >
          Cancelar
        </button>
      )}
    </div>
  );
}
