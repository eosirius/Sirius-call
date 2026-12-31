import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { updateStage, type Channel, type Group } from "../../lib/api";
import { AUTO_PROMOTE_CHOICES, STAGE_DESCRIPTION_MAX, STAGE_TOPIC_MAX } from "../../lib/stage";
import { PrimaryButton } from "../account/controls";
import Field, { FormError } from "../auth/Field";
import Modal from "../Modal";

const area =
  "w-full resize-none rounded-lg border border-surface-600 bg-surface-900/80 px-3 py-2 text-ink placeholder-gray-500 outline-none focus:border-accent focus:ring-2 focus:ring-accent/40";

/** Editar o palco: tópico, descrição e promoção automática da fila. Exige "stage.moderate". */
export default function StageEditDialog({ group, channel, onClose, onSaved }: { group: Group; channel: Channel; onClose: () => void; onSaved: () => Promise<void> }) {
  const { loading, error, run } = useAsyncAction();
  const stage = channel.stage;
  const [topic, setTopic] = useState(stage?.topic ?? "");
  const [description, setDescription] = useState(stage?.description ?? "");
  const [auto, setAuto] = useState(stage?.autoPromoteMin ?? 0);

  return (
    <Modal title={`Editar palco: ${channel.name}`} onClose={onClose}>
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (loading) return;
          void run(async () => {
            await updateStage(group.id, channel.id, { topic: topic.trim() || null, description: description.trim() || null, autoPromoteMin: auto });
            await onSaved();
            onClose();
          }, "Não foi possível salvar o palco.");
        }}
      >
        <Field id="stage-topic" label="Tópico" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={STAGE_TOPIC_MAX} placeholder="Ex.: AMA com o time" autoFocus autoComplete="off" />
        <div>
          <label htmlFor="stage-description" className="mb-1 block text-xs font-semibold uppercase text-gray-300">
            Descrição
          </label>
          <textarea
            id="stage-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={STAGE_DESCRIPTION_MAX}
            rows={3}
            placeholder="Opcional: aparece no alto do palco"
            className={area}
          />
          <p className="mt-0.5 text-right text-[11px] text-gray-400">
            {description.length}/{STAGE_DESCRIPTION_MAX}
          </p>
        </div>
        <div>
          <label htmlFor="stage-auto" className="mb-1 block text-xs font-semibold uppercase text-gray-300">
            Promover quem levanta a mão
          </label>
          <select id="stage-auto" value={auto} onChange={(e) => setAuto(Number(e.target.value))} className={area}>
            {AUTO_PROMOTE_CHOICES.map((c) => (
              <option key={c.min} value={c.min}>
                {c.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-400">Com a promoção ligada, quem espera na fila o tempo escolhido passa a falar sozinho (a checagem roda a cada 30 s).</p>
        </div>
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={loading}>
          {loading ? "Aguarde..." : "Salvar palco"}
        </PrimaryButton>
      </form>
    </Modal>
  );
}
