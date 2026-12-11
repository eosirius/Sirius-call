import { useState, type FormEvent } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { createGroupWithIcon, IconUploadError, type IconChoice } from "../../lib/groups/iconChoice";
import IconPicker from "../groups/IconPicker";
import JoinInviteForm from "../invites/JoinInviteForm";
import Modal from "../Modal";

interface AddGroupDialogProps {
  /** Só contas criam grupos; convidados só entram por convite. */
  canCreate: boolean;
  onClose: () => void;
  /** Chamado com o id do grupo novo, para a tela selecioná-lo. */
  onCreated: (groupId: string) => Promise<void>;
  /** Entra num grupo com um convite. Lança erro se não valer. */
  onJoinCode: (code: string) => Promise<void>;
}

/** Criar uma constelação (com nome e foto) sua ou entrar na de um amigo com um convite. */
export default function AddGroupDialog({ canCreate, onClose, onCreated, onJoinCode }: AddGroupDialogProps) {
  const [name, setName] = useState("");
  const [choice, setChoice] = useState<IconChoice>({ kind: "none" });
  const { loading, error, run } = useAsyncAction();
  // Se a constelação foi criada mas a foto falhou: a mensagem fica aqui e o formulário some (criar de novo duplicaria a constelação).
  const [partial, setPartial] = useState<string | null>(null);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || loading) return;
    void run(async () => {
      try {
        const group = await createGroupWithIcon(trimmed, choice);
        await onCreated(group.id);
        onClose();
      } catch (err) {
        if (!(err instanceof IconUploadError)) throw err;
        // A constelação existe: seleciona, mas mantém a janela aberta com o aviso para a pessoa saber que a foto não foi.
        await onCreated(err.group.id);
        setPartial(err.message);
      }
    }, "Não foi possível criar.");
  }

  return (
    <Modal title="Nova constelação" size="md" onClose={onClose}>
      <div className="space-y-5">
        <section aria-labelledby="create-group-title" className="space-y-3">
          <h3 id="create-group-title" className="text-xs font-semibold uppercase text-gray-400">
            Criar uma constelação
          </h3>
          {partial ? (
            <div className="space-y-3">
              <p role="alert" className="rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {partial}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-accent px-3 py-1.5 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover"
              >
                Fechar
              </button>
            </div>
          ) : canCreate ? (
            <form onSubmit={handleSubmit} className="space-y-3">
              <p className="text-sm text-gray-300">
                Uma constelação reúne seus amigos e tem canais de voz próprios. Ela já nasce com o canal "Geral". Escolha uma foto da galeria do universo ou envie a sua.
              </p>
              <div>
                <label htmlFor="new-group-name" className="mb-1 block text-xs font-semibold uppercase text-gray-400">
                  Nome
                </label>
                <input
                  id="new-group-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={32}
                  autoFocus
                  placeholder="Nome da constelação"
                  className="w-full rounded bg-surface-900 px-2 py-1.5 text-sm text-white placeholder-gray-500 outline-none focus:ring-2 focus:ring-accent"
                />
              </div>
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase text-gray-400">Foto</h4>
                <IconPicker groupId={name.trim() || "nova"} currentIcon={null} value={choice} onChange={setChoice} canKeep={false} />
              </div>
              {error && (
                <p role="alert" className="text-xs text-red-400">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading || name.trim().length === 0}
                className="w-full rounded bg-accent px-3 py-2 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Aguarde..." : "Criar constelação"}
              </button>
            </form>
          ) : (
            <p className="text-sm text-gray-300">Convidados não criam constelações. Crie uma conta para ter as suas.</p>
          )}
        </section>

        <section aria-labelledby="join-group-title" className="space-y-2">
          <h3 id="join-group-title" className="text-xs font-semibold uppercase text-gray-400">
            Entrar com um convite
          </h3>
          <p className="text-sm text-gray-300">Cole o link ou o código que um amigo te mandou.</p>
          <JoinInviteForm
            onJoin={async (code) => {
              await onJoinCode(code);
              onClose();
            }}
          />
        </section>
      </div>
    </Modal>
  );
}
