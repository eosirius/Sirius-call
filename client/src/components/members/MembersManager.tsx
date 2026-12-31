import SkeletonRows from "../Skeleton";
import { useMemo, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { useAuth } from "../../hooks/useAuth";
import { useGroupMembers } from "../../hooks/useGroupMembers";
import { banMember, kickMember, setMemberRole, type Group, type GroupMember } from "../../lib/api";
import { formatInviteCode } from "../../lib/invites/code";
import { fullDate, relativeTime, searchKey } from "../../lib/groups/memberFormat";
import Avatar from "../Avatar";
import Badge from "../Badge";
import ConfirmButton from "../groups/ConfirmButton";
import GroupIcon from "../groups/GroupIcon";
import { CrownIcon, LinkIcon, SearchIcon, UsersIcon } from "../icons";
import RoleTag from "../RoleTag";
import MemberRolesDialog from "../roles/MemberRolesDialog";
import { TimeoutBadge } from "./TimeoutControl";
import { roleTextClass } from "../../lib/roles";

interface MembersManagerProps {
  group: Group;
  onClose: () => void;
  /** Consulta a lista de grupos de novo (expulsar, banir ou mudar cargo muda o que o resto do app mostra). */
  onChanged: () => Promise<void>;
}

type SortOrder = "recent" | "oldest";

const actionButton =
  "rounded-lg bg-surface-600 px-2.5 py-1 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60";

/** Quando a pessoa entrou na constelação, para ordenar: quem não tem a data registrada é anterior ao registro, então vale "o mais antigo de todos". */
function joinedKey(m: GroupMember): number {
  return m.joinedAt ?? Number.NEGATIVE_INFINITY;
}

/** "Membro desde" e "Ingressou no Sirius-call": uma data relativa e, embaixo, a data completa. */
function DateCell({ at, missing }: { at: number | null; missing: string }) {
  if (at === null) return <span className="text-gray-500">{missing}</span>;
  return (
    <span title={fullDate(at)}>
      <span className="block">{relativeTime(at)}</span>
      <span className="block text-xs text-gray-400">{fullDate(at)}</span>
    </span>
  );
}

function OriginCell({ member }: { member: GroupMember }) {
  const origin = member.origin;
  if (!origin || origin.type === "unknown") return <span className="text-gray-500">Não registrada</span>;
  if (origin.type === "creator") {
    return (
      <span className="inline-flex items-center gap-1.5 text-accent-hover">
        <CrownIcon className="h-4 w-4" />
        Criador
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-800 px-2 py-0.5 font-mono text-xs" title="Convite usado para entrar">
      <LinkIcon className="h-3.5 w-3.5 text-gray-400" />
      {formatInviteCode(origin.code)}
    </span>
  );
}

/**
 * A tela de gestão de membros do Comandante: uma tabela com cada pessoa, desde quando está na constelação, desde quando tem
 * conta no Sirius-call, como entrou (criador ou o código do convite) e o cargo, com busca, ordenação e ações rápidas.
 * O servidor só entrega estes dados a quem tem a permissão e confere cada ação de novo.
 */
export default function MembersManager({ group, onClose, onChanged }: MembersManagerProps) {
  const { state } = useAuth();
  const selfId = state.status === "authenticated" ? state.user.id : null;
  const { members, error: loadError, reload } = useGroupMembers(group.id);
  const act = useAsyncAction();
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<SortOrder>("recent");
  const [rolesOf, setRolesOf] = useState<string | null>(null);
  const rolesMember = rolesOf ? members?.find((m) => m.id === rolesOf) : undefined;

  const rows = useMemo(() => {
    if (!members) return [];
    const needle = searchKey(query.trim());
    const filtered = needle ? members.filter((m) => searchKey(m.name).includes(needle) || (m.realName !== null && searchKey(m.realName).includes(needle)) || (m.username !== null && searchKey(m.username).includes(needle))) : members;
    // O mesmo instante desempata pelo nome, para a ordem não pular a cada atualização.
    return [...filtered].sort((a, b) => {
      const diff = joinedKey(b) - joinedKey(a);
      const byDate = Number.isNaN(diff) ? 0 : order === "recent" ? diff : -diff;
      return byDate || a.name.localeCompare(b.name, "pt-BR");
    });
  }, [members, query, order]);

  function change(action: () => Promise<void>, fallback: string) {
    void act.run(async () => {
      await action();
      await Promise.all([reload(), onChanged()]);
    }, fallback);
  }

  return (
    <section
      aria-label="Gestão de membros"
      className="ui-rise absolute inset-2 z-20 flex flex-col overflow-hidden rounded-2xl bg-surface-800 panel md:inset-3"
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-surface-600/50 px-4 py-3">
        <GroupIcon groupId={group.id} icon={group.icon} glyphClassName="h-8 w-8 shrink-0 text-accent-hover" boxClassName="h-9 w-9" />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 truncate font-semibold">
            <UsersIcon className="h-5 w-5 shrink-0 text-gray-300" />
            Membros de {group.name}
          </h2>
          <p className="text-xs text-gray-400">{members ? (members.length === 1 ? "1 membro" : `${members.length} membros`) : "Carregando..."}</p>
        </div>

        <label className="relative block min-w-[10rem] flex-1 sm:w-72 sm:flex-none">
          <span className="sr-only">Buscar membro por nome</span>
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar membro"
            className="w-full rounded-lg bg-surface-900 py-1.5 pl-8 pr-2 text-sm text-ink placeholder-gray-500 outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <span className="sr-only sm:not-sr-only">Ordenar</span>
          <select
            value={order}
            onChange={(e) => setOrder(e.target.value === "oldest" ? "oldest" : "recent")}
            className="rounded-lg bg-surface-900 px-2 py-1.5 text-sm text-ink outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="recent">Mais recentes</option>
            <option value="oldest">Mais antigos</option>
          </select>
        </label>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar gestão de membros"
          title="Fechar"
          className="rounded px-2 text-2xl leading-none text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
        >
          ×
        </button>
      </header>

      {(act.error || loadError) && (
        <p role="alert" className="mx-4 mt-3 rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {act.error ?? loadError}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-4">
        {members === null ? (
          <div className="mt-4 max-w-md">
            <SkeletonRows count={6} label="Carregando os membros..." />
          </div>
        ) : rows.length === 0 ? (
          <p className="mt-4 text-sm text-gray-400">Nenhum membro encontrado para "{query.trim()}".</p>
        ) : (
          <table className="mt-3 w-full min-w-[46rem] border-separate border-spacing-0 text-left text-sm">
            <caption className="sr-only">Membros da constelação {group.name}</caption>
            <thead>
              <tr className="text-xs uppercase tracking-wide text-gray-400">
                <th scope="col" className="sticky top-0 bg-surface-800 px-2 py-2 font-semibold">Membro</th>
                <th scope="col" className="sticky top-0 bg-surface-800 px-2 py-2 font-semibold">Membro desde</th>
                <th scope="col" className="sticky top-0 bg-surface-800 px-2 py-2 font-semibold">Ingressou no Sirius-call</th>
                <th scope="col" className="sticky top-0 bg-surface-800 px-2 py-2 font-semibold">Forma de entrada</th>
                <th scope="col" className="sticky top-0 bg-surface-800 px-2 py-2 font-semibold">Cargo</th>
                <th scope="col" className="sticky top-0 bg-surface-800 px-2 py-2 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const isMe = m.id === selfId;
                const hasActions = m.canSetRole || m.canSetRoles || m.canKick || m.canBan;
                return (
                  <tr key={m.id} className="hover:bg-surface-700/50">
                    <td className="border-t border-surface-600/40 px-2 py-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar avatar={m.avatar} name={m.name} frame={m.frame} className="h-9 w-9 shrink-0 text-xs" />
                        <div className="min-w-0">
                          <p className="flex min-w-0 items-center gap-1.5 font-medium">
                            <span className="truncate">{m.name}</span>
                            {isMe && <span className="text-xs font-normal text-gray-400">(você)</span>}
                            <Badge badge={m.badge} compact />
                            <TimeoutBadge until={m.timeoutUntil} />
                          </p>
                          <p className="truncate text-xs text-gray-400">
                            {m.guest ? "Convidado" : m.username ? `@${m.username}` : (m.realName ?? "")}
                            {m.realName && m.username ? ` · apelido de ${m.realName}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="border-t border-surface-600/40 px-2 py-2 text-gray-200">
                      <DateCell at={m.joinedAt} missing="Antes do registro" />
                    </td>
                    <td className="border-t border-surface-600/40 px-2 py-2 text-gray-200">
                      <DateCell at={m.accountCreatedAt} missing="—" />
                    </td>
                    <td className="border-t border-surface-600/40 px-2 py-2 text-gray-200">
                      <OriginCell member={m} />
                    </td>
                    <td className="border-t border-surface-600/40 px-2 py-2">
                      <RoleTag role={m.role} showMember className="text-xs" />
                      {m.roleIds.length > 0 && (
                        <span className="block text-xs">
                          {group.roles
                            .filter((r) => m.roleIds.includes(r.id))
                            .map((r, i) => (
                              <span key={r.id} className={roleTextClass(r.color) || "text-gray-400"}>
                                {i > 0 ? " · " : ""}
                                {r.icon ? `${r.icon} ` : ""}
                                {r.name}
                              </span>
                            ))}
                        </span>
                      )}
                    </td>
                    <td className="border-t border-surface-600/40 px-2 py-2">
                      {hasActions ? (
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {m.canSetRole && (
                            <button
                              type="button"
                              disabled={act.loading}
                              className={actionButton}
                              onClick={() => change(() => setMemberRole(group.id, m.id, m.role === "moderator" ? "member" : "moderator"), "Não foi possível mudar o cargo.")}
                            >
                              {m.role === "moderator" ? "Tirar Oficial" : "Tornar Oficial"}
                            </button>
                          )}
                          {m.canSetRoles && (
                            <button type="button" disabled={act.loading} className={actionButton} onClick={() => setRolesOf(m.id)}>
                              Cargos
                            </button>
                          )}
                          {m.canKick && (
                            <ConfirmButton label="Expulsar" confirmLabel="Expulsar?" onConfirm={() => change(() => kickMember(group.id, m.id), "Não foi possível expulsar.")} />
                          )}
                          {m.canBan && (
                            <ConfirmButton label="Banir" confirmLabel="Banir?" onConfirm={() => change(() => banMember(group.id, m.id), "Não foi possível banir.")} />
                          )}
                        </div>
                      ) : (
                        <span className="block text-right text-xs text-gray-500">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {rolesMember && <MemberRolesDialog group={group} member={rolesMember} onClose={() => setRolesOf(null)} onChanged={async () => { await Promise.all([reload(), onChanged()]); }} />}
    </section>
  );
}
