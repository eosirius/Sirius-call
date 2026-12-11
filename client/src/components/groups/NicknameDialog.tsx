import { useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { setGroupNickname, type Group } from "../../lib/api";
import Field, { FormError } from "../auth/Field";
import { PrimaryButton, SecondaryButton } from "../account/controls";
import Modal from "../Modal";

interface NicknameDialogProps {
  group: Group;
  /** Nome da sua conta, mostrado quando não há apelido. */
  accountName: string;
  onClose: () => void;
  /** Consulta a lista de constelações de novo (o apelido novo aparece em membros, chat e chamadas). */
  onSaved: () => Promise<void>;
}

/** Apelido só nesta constelação: não muda o nome da conta nem o seu nome nas outras constelações. */
export default function NicknameDialog({ group, accountName, onClose, onSaved }: NicknameDialogProps) {
  const { loading, error, run } = useAsyncAction();
  const [value, setValue] = useState(group.nickname ?? "");
  const trimmed = value.trim().replace(/\s+/g, " ");
  const unchanged = trimmed === (group.nickname ?? "");

  function save(nickname: string | null) {
    void run(async () => {
      await setGroupNickname(group.id, nickname);
      await onSaved();
      onClose();
    }, "Não foi possível salvar o apelido.");
  }

  return (
    <Modal title="Apelido nesta constelação" onClose={onClose}>
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!unchanged && trimmed.length > 0 && !loading) save(trimmed);
        }}
      >
        <p className="text-sm text-gray-300">
          Em <strong>{group.name}</strong> as pessoas verão esse nome (na lista de membros, no chat e nas chamadas). Ele não muda o nome da sua conta nem o que você usa em outras constelações.
        </p>
        <Field id="nickname" label="Apelido" value={value} onChange={(e) => setValue(e.target.value)} maxLength={24} placeholder={accountName} autoFocus autoComplete="off" />
        <p className="text-xs text-gray-400">Até 24 caracteres. Sem apelido, você aparece como {accountName}.</p>
        <FormError message={error} />
        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton type="submit" disabled={loading || unchanged || trimmed.length === 0}>
            {loading ? "Aguarde..." : "Salvar apelido"}
          </PrimaryButton>
          {group.nickname && (
            <SecondaryButton disabled={loading} onClick={() => save(null)}>
              Tirar apelido
            </SecondaryButton>
          )}
        </div>
      </form>
    </Modal>
  );
}
