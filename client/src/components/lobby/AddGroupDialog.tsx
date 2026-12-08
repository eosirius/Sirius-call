import { createGroup } from "../../lib/api";
import InlineCreateForm from "../groups/InlineCreateForm";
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

/** O "+" da faixa de grupos: criar um grupo seu ou entrar no de um amigo com um convite. */
export default function AddGroupDialog({ canCreate, onClose, onCreated, onJoinCode }: AddGroupDialogProps) {
  return (
    <Modal title="Adicionar grupo" onClose={onClose}>
      <div className="space-y-5">
        <section aria-labelledby="create-group-title" className="space-y-2">
          <h3 id="create-group-title" className="text-xs font-semibold uppercase text-gray-400">
            Criar um grupo
          </h3>
          {canCreate ? (
            <>
              <p className="text-sm text-gray-300">
                Um grupo reúne seus amigos e tem canais de voz próprios. Ele já nasce com o canal "Geral".
              </p>
              <InlineCreateForm
                autoFocus
                label="Nome do novo grupo"
                placeholder="Nome do grupo"
                buttonLabel="Criar"
                onCreate={async (name) => {
                  const group = await createGroup(name);
                  await onCreated(group.id);
                  onClose();
                }}
              />
            </>
          ) : (
            <p className="text-sm text-gray-300">Convidados não criam grupos. Crie uma conta para ter os seus.</p>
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
