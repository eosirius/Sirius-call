import { useEffect, useState } from "react";
import { useStage } from "../../hooks/useStage";
import { HandRaiseIcon, MicIcon, PencilIcon, StageIcon } from "../icons";
import StageEditDialog from "../groups/StageEditDialog";

const small =
  "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-wait disabled:opacity-60";

/** "Convidar para falar": o moderador chama alguém (da fila ou da plateia) para o palco. */
export function InviteButton({ subjectId, name }: { subjectId: string; name: string }) {
  const stage = useStage();
  return (
    <button
      type="button"
      disabled={stage.busy || stage.closed}
      onClick={() => stage.invite(subjectId)}
      aria-label={`Convidar ${name} para falar`}
      title={stage.closed ? "O palco está fechado" : "Convidar para falar"}
      className={`${small} bg-accent text-surface-900 hover:bg-accent-hover`}
    >
      <MicIcon className="h-3.5 w-3.5" />
      Convidar
    </button>
  );
}

/** "Remover do palco": o moderador devolve um speaker para a plateia (a conexão continua, só o microfone para). */
export function RemoveButton({ subjectId, name }: { subjectId: string; name: string }) {
  const stage = useStage();
  return (
    <button
      type="button"
      disabled={stage.busy}
      onClick={() => stage.remove(subjectId)}
      aria-label={`Remover ${name} do palco`}
      title="Remover do palco"
      className={`${small} bg-surface-600 text-ink hover:bg-surface-600/70`}
    >
      Remover do palco
    </button>
  );
}

/** Quem não é moderador: levantar e baixar a mão (plateia) ou sair do palco (speaker). */
export function MyStageButton() {
  const stage = useStage();
  if (stage.isModerator) return null;
  if (stage.isSpeaker) {
    return (
      <button type="button" disabled={stage.busy} onClick={stage.leave} className={`${small} bg-surface-600 text-ink hover:bg-surface-600/70`}>
        <StageIcon className="h-3.5 w-3.5" />
        Sair do palco
      </button>
    );
  }
  if (!stage.canRequest && !stage.handRaised) return null;
  return (
    <button
      type="button"
      disabled={stage.busy}
      onClick={stage.handRaised ? stage.lower : stage.raise}
      aria-pressed={stage.handRaised}
      className={`${small} ${stage.handRaised ? "bg-accent text-surface-900 hover:bg-accent-hover" : "bg-surface-600 text-ink hover:bg-surface-600/70"}`}
    >
      <HandRaiseIcon className="h-3.5 w-3.5" />
      {stage.handRaised ? "Baixar mão" : "Levantar mão"}
    </button>
  );
}

/** A barra de ferramentas do moderador: editar o palco e fechar ou reabrir. */
export default function StageToolbar() {
  const stage = useStage();
  const [editing, setEditing] = useState(false);
  // Fechar o palco tira a fala de todo mundo: pede um segundo clique (volta ao normal em 4 s).
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  if (!stage.isModerator || !stage.group || !stage.channel) return null;
  return (
    <>
      <button type="button" onClick={() => setEditing(true)} className={`${small} bg-surface-600 text-ink hover:bg-surface-600/70`}>
        <PencilIcon className="h-3.5 w-3.5" />
        Editar palco
      </button>
      {stage.closed ? (
        <button type="button" disabled={stage.busy} onClick={stage.open} className={`${small} bg-accent text-surface-900 hover:bg-accent-hover`}>
          Reabrir palco
        </button>
      ) : (
        <button
          type="button"
          disabled={stage.busy}
          onClick={() => {
            if (armed) {
              setArmed(false);
              stage.close();
            } else setArmed(true);
          }}
          className={`${small} ${armed ? "bg-red-500 text-white hover:bg-red-500/90" : "bg-surface-600 text-ink hover:bg-surface-600/70"}`}
        >
          {armed ? "Todos viram plateia. Confirmar?" : "Fechar palco"}
        </button>
      )}
      {editing && <StageEditDialog group={stage.group} channel={stage.channel} onClose={() => setEditing(false)} onSaved={stage.refresh} />}
    </>
  );
}
