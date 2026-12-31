import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { createChannel, type Group } from "../../lib/api";
import { accessOf, createFields, type TextChannelAccess } from "../../lib/channels";
import { STAGE_TOPIC_MAX } from "../../lib/stage";
import { PrimaryButton } from "../account/controls";
import Field, { FormError } from "../auth/Field";
import Modal from "../Modal";
import ChannelPrivacyEditor from "./ChannelPrivacyEditor";

const choice = "flex-1 rounded-lg px-2 py-1.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

export type NewChannelKind = "voice" | "stage" | "text";

const HELP: Record<NewChannelKind, string> = {
  voice: "Todo mundo que entra pode falar. Criar um canal de voz cria só a voz (o chat da chamada fica dentro dela).",
  stage: "No palco poucas pessoas falam e todas as outras ouvem. Quem quer falar levanta a mão e um moderador chama.",
  text: "Um canal só de texto, sem chamada. Pode ser vinculado a um canal de voz e pode ser privado.",
};

/** Criar um canal na constelação (pelo menu de clique direito ou pelo "+"): de voz, de palco (poucos falam, muitos ouvem) ou só de texto. */
export default function CreateChannelDialog({
  group,
  kind: startKind,
  stage,
  onClose,
  onCreated,
}: {
  group: Group;
  kind?: NewChannelKind;
  /** Compatibilidade: abre já no palco. */
  stage?: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const { loading, error, run } = useAsyncAction();
  const [kind, setKind] = useState<NewChannelKind>(startKind ?? (stage ? "stage" : "voice"));
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [access, setAccess] = useState<TextChannelAccess>(() => accessOf(null));
  const trimmed = name.trim().replace(/\s+/g, " ");

  const tab = (value: NewChannelKind, label: string) => (
    <button type="button" role="radio" aria-checked={kind === value} onClick={() => setKind(value)} className={`${choice} ${kind === value ? "bg-accent text-surface-900" : "text-gray-300 hover:bg-surface-700"}`}>
      {label}
    </button>
  );

  return (
    <Modal title={`Novo canal em ${group.name}`} onClose={onClose}>
      <form
        className="max-h-[80vh] space-y-3 overflow-y-auto p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!trimmed || loading) return;
          void run(async () => {
            if (kind === "stage") await createChannel(group.id, trimmed, { type: "stage", ...(topic.trim() ? { topic: topic.trim() } : {}) });
            else if (kind === "text") await createChannel(group.id, trimmed, { type: "text", ...createFields(access) });
            else await createChannel(group.id, trimmed);
            await onCreated();
            onClose();
          }, "Não foi possível criar o canal.");
        }}
      >
        <div role="radiogroup" aria-label="Tipo do canal" className="flex gap-1 rounded-xl bg-surface-900/60 p-1">
          {tab("voice", "Voz")}
          {tab("text", "Texto")}
          {tab("stage", "Palco")}
        </div>
        <p className="text-xs text-gray-400">{HELP[kind]}</p>
        <Field
          id="new-channel-name"
          label="Nome do canal"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={32}
          placeholder={kind === "stage" ? "Palco" : kind === "text" ? "novo-canal-de-texto" : "Novo canal"}
          autoFocus
          autoComplete="off"
        />
        {kind === "stage" && <Field id="new-stage-topic" label="Tópico (opcional)" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={STAGE_TOPIC_MAX} placeholder="Ex.: AMA com o time" autoComplete="off" />}
        {kind === "text" && <ChannelPrivacyEditor group={group} value={access} onChange={setAccess} disabled={loading} />}
        <FormError message={error} />
        <PrimaryButton type="submit" disabled={loading || trimmed.length === 0}>
          {loading ? "Aguarde..." : kind === "stage" ? "Criar palco" : kind === "text" ? "Criar canal de texto" : "Criar canal"}
        </PrimaryButton>
      </form>
    </Modal>
  );
}
