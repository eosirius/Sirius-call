import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { renameChannel, updateChannelAccess, type Channel, type Group } from "../../lib/api";
import { accessOf, editFields, sameAccess, type TextChannelAccess } from "../../lib/channels";
import { PrimaryButton } from "../account/controls";
import Field, { FormError } from "../auth/Field";
import Modal from "../Modal";
import ChannelPrivacyEditor from "./ChannelPrivacyEditor";

/**
 * Editar um canal de TEXTO: nome, tópico, vínculo com um canal de voz e privacidade (o tipo do canal não muda depois de criado; para trocar, crie outro).
 * Carregado sob demanda (lazy) pelo menu do canal. Exige "channels.edit"; o servidor confere de novo.
 */
export default function EditChannelDialog({ group, channel, onClose, onSaved }: { group: Group; channel: Channel; onClose: () => void; onSaved: () => Promise<void> }) {
  const { loading, error, run } = useAsyncAction();
  const [name, setName] = useState(channel.name);
  const before = accessOf(channel);
  const [access, setAccess] = useState<TextChannelAccess>(before);
  const trimmed = name.trim().replace(/\s+/g, " ");
  const nameChanged = trimmed.length > 0 && trimmed !== channel.name;
  const accessChanged = !sameAccess(before, access);
  const [topic, setTopic] = useState(channel.chatTopic ?? "");
  const cleanTopic = topic.replace(/\s+/g, " ").trim();
  const topicChanged = cleanTopic !== (channel.chatTopic ?? "");
  const nothingToSave = !nameChanged && !accessChanged && !topicChanged;

  return (
    <Modal title={`Editar #${channel.name}`} onClose={onClose}>
      <form
        className="max-h-[80vh] space-y-3 overflow-y-auto p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (loading || trimmed.length === 0 || nothingToSave) return;
          void run(async () => {
            if (nameChanged) await renameChannel(group.id, channel.id, trimmed);
            if (accessChanged || topicChanged) {
              await updateChannelAccess(group.id, channel.id, { ...(accessChanged ? editFields(access) : {}), ...(topicChanged ? { chatTopic: cleanTopic || null } : {}) });
            }
            await onSaved();
            onClose();
          }, "Não foi possível salvar o canal.");
        }}
      >
        <Field id="edit-channel-name" label="Nome do canal" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoFocus autoComplete="off" />
        <Field id="edit-channel-topic" label="Tópico (opcional)" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} autoComplete="off" />
        <ChannelPrivacyEditor group={group} value={access} onChange={setAccess} disabled={loading} />
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={loading || trimmed.length === 0 || nothingToSave}>
          {loading ? "Aguarde..." : "Salvar"}
        </PrimaryButton>
      </form>
    </Modal>
  );
}
