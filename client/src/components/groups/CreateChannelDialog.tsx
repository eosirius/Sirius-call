import { createChannel, type Group } from "../../lib/api";
import Modal from "../Modal";
import InlineCreateForm from "./InlineCreateForm";

/** Criar um canal de voz na constelação (pelo menu de clique direito). */
export default function CreateChannelDialog({ group, onClose, onCreated }: { group: Group; onClose: () => void; onCreated: () => Promise<void> }) {
  return (
    <Modal title={`Novo canal em ${group.name}`} onClose={onClose}>
      <div className="p-4">
        <InlineCreateForm
          autoFocus
          label="Nome do novo canal"
          placeholder="Novo canal"
          buttonLabel="Criar canal"
          onCreate={async (name) => {
            await createChannel(group.id, name);
            await onCreated();
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}
