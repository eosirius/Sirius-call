import { useCallback, useEffect, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { createInvite, fetchInvites, revokeInvite, type Group, type Invite } from "../../lib/api";
import { copyText } from "../../lib/clipboard";
import {
  describeExpiry,
  describeUses,
  EXPIRY_OPTIONS,
  formatInviteCode,
  inviteLink,
  USES_OPTIONS,
  type InviteExpiry,
} from "../../lib/invites/code";
import ConfirmButton from "../groups/ConfirmButton";
import Modal from "../Modal";

interface InviteDialogProps {
  group: Group;
  onClose: () => void;
}

const selectClass =
  "w-full rounded bg-surface-900 px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent";
const smallButton =
  "rounded bg-surface-600 px-2 py-1 text-xs font-medium transition hover:bg-accent hover:text-surface-900 focus-visible:ring-2 focus-visible:ring-white outline-none";

/** Janela de quem gerencia convites (Comandante e Oficiais): cria convites (link ou código), copia e revoga (Oficial só os próprios). */
export default function InviteDialog({ group, onClose }: InviteDialogProps) {
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [expiresIn, setExpiresIn] = useState<InviteExpiry>("7d");
  const [maxUses, setMaxUses] = useState("");
  const [copied, setCopied] = useState<string | null>(null); // "<código>:link" ou "<código>:code"
  const list = useAsyncAction();
  const create = useAsyncAction();
  const { run: runList } = list;

  const load = useCallback(
    () =>
      runList(async () => {
        setInvites(await fetchInvites(group.id));
      }, "Não foi possível carregar os convites."),
    [group.id, runList]
  );

  useEffect(() => {
    void load();
  }, [load]);

  // O aviso "Copiado!" some depois de um instante.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  function handleCreate() {
    void create.run(async () => {
      const invite = await createInvite(group.id, {
        expiresIn,
        maxUses: maxUses === "" ? null : Number(maxUses),
      });
      setInvites((current) => [invite, ...(current ?? [])]);
    }, "Não foi possível criar o convite.");
  }

  async function copy(code: string, what: "link" | "code") {
    const ok = await copyText(what === "link" ? inviteLink(code) : formatInviteCode(code));
    setCopied(ok ? `${code}:${what}` : null);
  }

  function handleRevoke(code: string) {
    void list.run(async () => {
      await revokeInvite(group.id, code);
      setInvites((current) => (current ?? []).filter((i) => i.code !== code));
    }, "Não foi possível revogar o convite.");
  }

  return (
    <Modal title={`Convidar para ${group.name}`} size="md" onClose={onClose}>
      <p className="text-sm text-gray-300">
        Mande o link ou o código para os amigos. Quem entrar pelo convite passa a fazer parte do grupo ({group.memberCount}{" "}
        {group.memberCount === 1 ? "membro" : "membros"} agora).
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <label className="block text-xs font-semibold uppercase text-gray-400">
          Validade
          <select
            value={expiresIn}
            onChange={(e) => setExpiresIn(e.target.value as InviteExpiry)}
            className={`${selectClass} mt-1 normal-case`}
          >
            {EXPIRY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold uppercase text-gray-400">
          Usos
          <select value={maxUses} onChange={(e) => setMaxUses(e.target.value)} className={`${selectClass} mt-1 normal-case`}>
            {USES_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <button
        type="button"
        onClick={handleCreate}
        disabled={create.loading}
        className="mt-3 w-full rounded bg-accent px-3 py-2 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover disabled:opacity-50"
      >
        {create.loading ? "Criando..." : "Criar convite"}
      </button>
      {create.error && (
        <p role="alert" className="mt-2 rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {create.error}
        </p>
      )}

      <h3 className="mb-2 mt-5 text-xs font-semibold uppercase text-gray-400">Convites ativos</h3>
      {list.error && (
        <p role="alert" className="mb-2 rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {list.error}
        </p>
      )}
      {invites === null ? (
        <p className="text-sm text-gray-400">{list.error ? "" : "Carregando..."}</p>
      ) : invites.length === 0 ? (
        <p className="text-sm text-gray-400">Nenhum convite ativo. Crie um acima.</p>
      ) : (
        <ul className="space-y-2">
          {invites.map((invite) => (
            <li key={invite.code} className="rounded bg-surface-800 p-3">
              <div className="flex items-center justify-between gap-2">
                <code className="text-base font-semibold tracking-wider">{formatInviteCode(invite.code)}</code>
                {invite.canRevoke !== false && <ConfirmButton label="Revogar" confirmLabel="Revogar?" onConfirm={() => handleRevoke(invite.code)} />}
              </div>
              <p className="mt-0.5 text-xs text-gray-400">
                {describeExpiry(invite.expiresAt)} · {describeUses(invite.uses, invite.maxUses)}
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void copy(invite.code, "link")} className={smallButton}>
                  {copied === `${invite.code}:link` ? "Copiado!" : "Copiar link"}
                </button>
                <button type="button" onClick={() => void copy(invite.code, "code")} className={smallButton}>
                  {copied === `${invite.code}:code` ? "Copiado!" : "Copiar código"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
