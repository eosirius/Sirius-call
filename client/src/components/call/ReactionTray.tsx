import { useEffect } from "react";
import { useCallSignals } from "../../hooks/useCallSignals";
import { useStage } from "../../hooks/useStage";
import { REACTION_EMOJIS } from "../../lib/call/signals";
import { HandIcon } from "../icons";
import Soundboard from "./Soundboard";

/**
 * A bandeja acima do dock: as reações (sobem flutuando na tile de quem mandou, para todo mundo ver) e o botão de levantar a mão.
 * Fica aberta para mandar várias seguidas; Esc ou clicar fora fecha.
 */
export default function ReactionTray({ onClose }: { onClose: () => void }) {
  const { myHand, toggleHand, react, hands } = useCallSignals();
  // Num palco a mão levantada é a da fila (botão do palco); aqui só ficam as reações.
  const stage = useStage();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden="true" />
      <div
        role="group"
        aria-label="Reações e mão levantada"
        className="ui-pop-up fixed bottom-24 left-1/2 z-40 flex -translate-x-1/2 origin-bottom flex-col gap-1.5 overflow-y-auto rounded-2xl bg-surface-700 p-2 panel max-h-[calc(100vh-8rem)] max-sm:bottom-20"
      >
        <div className="flex items-center gap-0.5">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => react(emoji)}
              aria-label={`Reagir com ${emoji}`}
              className="flex h-10 w-10 items-center justify-center rounded-full text-xl leading-none outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
            >
              {emoji}
            </button>
          ))}
        </div>
        {!stage.active && (
        <button
          type="button"
          onClick={toggleHand}
          aria-pressed={myHand}
          className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ink ${
            myHand ? "bg-accent text-surface-900 hover:bg-accent-hover" : "bg-surface-600 text-ink hover:bg-surface-600/70"
          }`}
        >
          <HandIcon className="h-4 w-4" />
          {myHand ? "Baixar a mão" : "Levantar a mão"}
          {hands.length > 0 && <span className="rounded-full bg-surface-900/30 px-1.5 text-xs">{hands.length}</span>}
        </button>
        )}
        <Soundboard />
      </div>
    </>
  );
}
