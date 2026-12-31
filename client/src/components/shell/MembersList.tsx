import SkeletonRows from "../Skeleton";
import { useCallback, useEffect, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { banMember, disconnectMember, fetchMembers, kickMember, setMemberRole, type Group, type GroupMember } from "../../lib/api";
import Avatar from "../Avatar";
import Badge from "../Badge";
import FriendAction from "../friends/FriendAction";
import ConfirmButton from "../groups/ConfirmButton";
import TimeoutControl, { TimeoutBadge } from "../members/TimeoutControl";
import Toast from "../Toast";
import { useToast } from "../../hooks/useToast";
import ProfileCard from "../profile/ProfileCard";
import RoleTag from "../RoleTag";
import TransferDialog from "./TransferDialog";

interface MembersListProps {
  group: Group;
  /** Consulta a lista de grupos de novo (cargo ou expulsão mudam o que o resto do app mostra). */
  onChanged: () => Promise<void>;
}

const actionButton =
  "rounded-lg bg-surface-600 px-2.5 py-1 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60";

/** A pessoa está numa chamada de algum canal desta constelação agora (a lista de presença do grupo). */
function inCall(group: Group, subjectId: string): boolean {
  return group.channels.some((c) => c.participants.some((p) => p.identity.split(".")[0] === subjectId));
}

/**
 * A tripulação completa (esteja ou não em chamada), do cargo mais alto para o mais baixo. Quem tem permissão vê, em cada
 * pessoa de nível menor, os botões de cargo e de expulsão; o servidor confere tudo de novo, então estes botões são só comodidade.
 */
export default function MembersList({ group, onChanged }: MembersListProps) {
  const { state } = useAuth();
  const selfId = state.status === "authenticated" ? state.user.id : null;
  const [members, setMembers] = useState<GroupMember[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [transferTo, setTransferTo] = useState<GroupMember | null>(null);
  const { toast, show: showToast } = useToast();
  const load = useAsyncAction();
  const act = useAsyncAction();
  const { run: runLoad } = load;
  const groupId = group.id;

  const reload = useCallback(
    () =>
      runLoad(async () => {
        setMembers(await fetchMembers(groupId));
      }, "Não foi possível carregar a tripulação."),
    [groupId, runLoad]
  );

  // Carrega ao abrir e atualiza de vez em quando enquanto a aba está à vista (cargos mudam, gente entra e sai).
  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [reload]);

  function change(action: () => Promise<void>, fallback: string) {
    void act.run(async () => {
      await action();
      await Promise.all([reload(), onChanged()]);
    }, fallback);
  }

  if (members === null) {
    return load.error ? (
      <p role="alert" className="text-sm text-red-400">
        {load.error}
      </p>
    ) : (
      <SkeletonRows count={5} label="Carregando a tripulação..." />
    );
  }

  return (
    <>
      {(act.error || load.error) && (
        <p role="alert" className="mb-2 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
          {act.error ?? load.error}
        </p>
      )}
      <ul className="ui-fade space-y-1" aria-label="Tripulação">
        {members.map((m) => {
          const isMe = m.id === selfId;
          const open = openId === m.id;
          return (
            <li key={m.id}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : m.id)}
                className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Avatar avatar={m.avatar} name={m.name} frame={m.frame} className="h-7 w-7 text-xs" />
                <span className="min-w-0 flex-1 truncate">
                  {m.name}
                  {m.realName && <span className="text-gray-400" title="Nome da conta"> ({m.realName})</span>}
                  {isMe && <span className="text-gray-400"> (você)</span>}
                </span>
                <TimeoutBadge until={m.timeoutUntil} />
                <Badge badge={m.badge} compact />
                <RoleTag role={m.role} />
              </button>

              {open && (
                <div className="mt-1">
                  <ProfileCard
                    name={m.name}
                    avatar={m.avatar}
                    banner={m.banner}
                    frame={m.frame}
                    badge={m.badge}
                    role={m.role}
                    subtitle={m.guest ? "Convidado" : undefined}
                  />
                  {!m.guest && !isMe && <FriendAction userId={m.id} />}
                  {(m.canSetRole || (m.canDisconnect && inCall(group, m.id)) || m.canKick || m.canBan || m.canTransfer || m.canTimeout) && (
                    <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5">
                      {m.canSetRole && (
                        <button
                          type="button"
                          disabled={act.loading}
                          className={actionButton}
                          onClick={() => change(() => setMemberRole(group.id, m.id, m.role === "moderator" ? "member" : "moderator"), "Não foi possível mudar o cargo.")}
                        >
                          {m.role === "moderator" ? "Tirar cargo de Oficial" : "Tornar Oficial"}
                        </button>
                      )}
                      {m.canTimeout && (
                        <TimeoutControl
                          groupId={group.id}
                          member={m}
                          onDone={(message) => {
                            showToast(message, "success");
                            void Promise.all([reload(), onChanged()]);
                          }}
                          onError={(err) => showToast(err instanceof Error ? err.message : "Não foi possível mudar o timeout.", "error")}
                        />
                      )}
                      {m.canDisconnect && inCall(group, m.id) && (
                        <ConfirmButton
                          label="Tirar da chamada"
                          confirmLabel="Tirar da chamada?"
                          onConfirm={() => change(() => disconnectMember(group.id, m.id), "Não foi possível tirar da chamada.")}
                        />
                      )}
                      {m.canKick && (
                        <ConfirmButton
                          label="Expulsar da constelação"
                          confirmLabel="Expulsar da constelação?"
                          onConfirm={() => change(() => kickMember(group.id, m.id), "Não foi possível expulsar.")}
                        />
                      )}
                      {m.canBan && (
                        <ConfirmButton
                          label="Banir"
                          confirmLabel="Banir da constelação?"
                          onConfirm={() => change(() => banMember(group.id, m.id), "Não foi possível banir.")}
                        />
                      )}
                      {m.canTransfer && (
                        <button type="button" disabled={act.loading} className={actionButton} onClick={() => setTransferTo(m)}>
                          Transferir comando…
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Toast toast={toast} />
      {transferTo && (
        <TransferDialog
          group={group}
          target={transferTo}
          onClose={() => setTransferTo(null)}
          onDone={async () => {
            await Promise.all([reload(), onChanged()]);
          }}
        />
      )}
    </>
  );
}
