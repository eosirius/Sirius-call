import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import type { Group } from "../../lib/api";
import { saveGroupEdit, type IconChoice } from "../../lib/groups/iconChoice";
import Modal from "../Modal";
import IconPicker from "./IconPicker";

interface EditGroupDialogProps {
  group: Group;
  onClose: () => void;
  /** Consulta a lista de grupos de novo (a foto e o nome aparecem em vários lugares). */
  onSaved: () => Promise<void>;
}

/** Editar nome e foto da constelação. Só o Comandante chega aqui (o servidor confere de novo ao salvar). */
export default function EditGroupDialog({ group, onClose, onSaved }: EditGroupDialogProps) {
  const [name, setName] = useState(group.name);
  const [choice, setChoice] = useState<IconChoice>({ kind: "keep" });
  const { loading, error, run } = useAsyncAction();

  const trimmed = name.trim();
  const changed = trimmed !== group.name || choice.kind !== "keep";

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!trimmed || !changed || loading) return;
    void run(async () => {
      await saveGroupEdit(group, trimmed, choice);
      await onSaved();
      onClose();
    }, "Não foi possível salvar.");
  }

  return (
    <Modal title="Editar constelação" size="md" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="edit-group-name" className="mb-1 block text-xs font-semibold uppercase text-gray-400">
            Nome
          </label>
          <input
            id="edit-group-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={32}
            autoFocus
            className="w-full rounded bg-surface-900 px-2 py-1.5 text-sm text-white outline-none focus:ring-2 focus:ring-accent"
          />
        </div>
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase text-gray-400">Foto</h3>
          <IconPicker groupId={group.id} currentIcon={group.icon} value={choice} onChange={setChoice} canKeep />
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-400">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || !trimmed || !changed}
            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
