import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { createChannel, type Group } from "../../lib/api";
import { STAGE_TOPIC_MAX } from "../../lib/stage";
import { PrimaryButton } from "../account/controls";
import Field, { FormError } from "../auth/Field";
import Modal from "../Modal";

const choice = "flex-1 rounded-lg px-3 py-1.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

/** Criar um canal na constelação (pelo menu de clique direito): de voz, ou de palco (poucos falam, muitos ouvem). */
export default function CreateChannelDialog({ group, stage: startAsStage = false, onClose, onCreated }: { group: Group; stage?: boolean; onClose: () => void; onCreated: () => Promise<void> }) {
  const { loading, error, run } = useAsyncAction();
  const [stage, setStage] = useState(startAsStage);
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const trimmed = name.trim().replace(/\s+/g, " ");

  return (
    <Modal title={`Novo canal em ${group.name}`} onClose={onClose}>
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!trimmed || loading) return;
          void run(async () => {
            await createChannel(group.id, trimmed, stage ? { type: "stage", ...(topic.trim() ? { topic: topic.trim() } : {}) } : {});
            await onCreated();
            onClose();
          }, "Não foi possível criar o canal.");
        }}
      >
        <div role="radiogroup" aria-label="Tipo do canal" className="flex gap-1 rounded-xl bg-surface-900/60 p-1">
          <button type="button" role="radio" aria-checked={!stage} onClick={() => setStage(false)} className={`${choice} ${!stage ? "bg-accent text-surface-900" : "text-gray-300 hover:bg-surface-700"}`}>
            Canal de voz
          </button>
          <button type="button" role="radio" aria-checked={stage} onClick={() => setStage(true)} className={`${choice} ${stage ? "bg-accent text-surface-900" : "text-gray-300 hover:bg-surface-700"}`}>
            Canal de palco
          </button>
        </div>
        <p className="text-xs text-gray-400">
          {stage ? "No palco poucas pessoas falam e todas as outras ouvem. Quem quer falar levanta a mão e um moderador chama." : "Todo mundo que entra pode falar, e o canal tem o chat de texto."}
        </p>
        <Field id="new-channel-name" label="Nome do canal" value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder={stage ? "Palco" : "Novo canal"} autoFocus autoComplete="off" />
        {stage && <Field id="new-stage-topic" label="Tópico (opcional)" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={STAGE_TOPIC_MAX} placeholder="Ex.: AMA com o time" autoComplete="off" />}
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={loading || trimmed.length === 0}>
          {loading ? "Aguarde..." : stage ? "Criar palco" : "Criar canal"}
        </PrimaryButton>
      </form>
    </Modal>
  );
}
