import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { transferOwnership, type Group, type GroupMember } from "../../lib/api";
import Modal from "../Modal";

interface TransferDialogProps {
  group: Group;
  /** Quem vai assumir o comando. */
  target: GroupMember;
  onClose: () => void;
  /** Depois de dar certo (o app consulta os grupos de novo). */
  onDone: () => Promise<void>;
}

/**
 * Passar o comando é grave: o diálogo explica o que muda e só libera o botão quando o nome da constelação é digitado
 * igualzinho. O servidor confere o mesmo texto (e todas as regras) de novo; isto aqui é só para evitar um clique sem querer.
 */
export default function TransferDialog({ group, target, onClose, onDone }: TransferDialogProps) {
  const [typed, setTyped] = useState("");
  const action = useAsyncAction();
  const matches = typed.trim() === group.name;

  function submit() {
    if (!matches || action.loading) return;
    void action.run(async () => {
      await transferOwnership(group.id, target.id, typed);
      await onDone();
      onClose();
    }, "Não foi possível transferir o comando.");
  }

  return (
    <Modal title="Transferir o comando" size="md" onClose={onClose}>
      <p className="text-sm text-gray-300">
        <strong className="text-white">{target.name}</strong> vai passar a ser o Comandante de <strong className="text-white">{group.name}</strong>.
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-300">
        <li>Você passa a ser Oficial (ou Tripulante, se a constelação já tiver o máximo de Oficiais).</li>
        <li>Só o novo Comandante apaga a constelação, apaga canais e dá ou tira o cargo de Oficial.</li>
        <li>Para ter o comando de volta, o novo Comandante precisa passá-lo a você.</li>
      </ul>

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label htmlFor="transfer-confirm" className="block text-xs font-semibold uppercase text-gray-400">
          Digite <span className="normal-case text-white">{group.name}</span> para confirmar
        </label>
        <input
          id="transfer-confirm"
          value={typed}
          autoComplete="off"
          autoFocus
          onChange={(e) => setTyped(e.target.value)}
          className="mt-1 w-full rounded bg-surface-900 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
        {action.error && (
          <p role="alert" className="mt-2 rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
            {action.error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded px-3 py-2 text-sm text-gray-300 transition hover:bg-surface-600">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!matches || action.loading}
            className="rounded bg-red-500 px-3 py-2 text-sm font-semibold text-white outline-none transition hover:bg-red-600 focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {action.loading ? "Transferindo..." : "Transferir o comando"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
