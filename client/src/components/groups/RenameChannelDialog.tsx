import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { renameChannel, type Channel, type Group } from "../../lib/api";
import { PrimaryButton } from "../account/controls";
import Field, { FormError } from "../auth/Field";
import Modal from "../Modal";

/** Trocar o nome de um canal (o canal de voz e o chat de texto dele são o mesmo canal, então o nome muda nos dois). */
export default function RenameChannelDialog({ group, channel, onClose, onSaved }: { group: Group; channel: Channel; onClose: () => void; onSaved: () => Promise<void> }) {
  const { loading, error, run } = useAsyncAction();
  const [value, setValue] = useState(channel.name);
  const trimmed = value.trim().replace(/\s+/g, " ");
  const unchanged = trimmed === channel.name;

  return (
    <Modal title="Renomear canal" onClose={onClose}>
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (unchanged || trimmed.length === 0 || loading) return;
          void run(async () => {
            await renameChannel(group.id, channel.id, trimmed);
            await onSaved();
            onClose();
          }, "Não foi possível renomear o canal.");
        }}
      >
        <p className="text-sm text-gray-300">
          O nome vale para o canal de voz e para o chat de texto dele em <strong>{group.name}</strong>.
        </p>
        <Field id="channel-name" label="Nome do canal" value={value} onChange={(e) => setValue(e.target.value)} maxLength={32} autoFocus autoComplete="off" />
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={loading || unchanged || trimmed.length === 0}>
          {loading ? "Aguarde..." : "Salvar nome"}
        </PrimaryButton>
      </form>
    </Modal>
  );
}
