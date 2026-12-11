import SkeletonRows from "../Skeleton";
import { useMemo, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useGroupMembers } from "../../hooks/useGroupMembers";
import type { Group, GroupMember, MemberStatus } from "../../lib/api";
import { fullDate, relativeTime } from "../../lib/groups/memberFormat";
import { can } from "../../lib/roles";
import Avatar from "../Avatar";
import Badge from "../Badge";
import StatusDot, { STATUS_LABEL } from "../friends/StatusDot";
import FriendAction from "../friends/FriendAction";
import ProfileCard from "../profile/ProfileCard";
import { CrownIcon, UsersIcon } from "../icons";

interface MemberSidebarProps {
  group: Group;
  onClose: () => void;
  /** Abre o painel de tripulação com as abas (em chamada, banidos, registro). */
  onOpenCrew: () => void;
  /** Abre a tela detalhada de membros (só quem tem a permissão). */
  onManage: () => void;
}

/** Cada seção da lista: o título, os membros e o número. */
interface Section {
  id: "owner" | "online" | "offline";
  title: string;
  members: GroupMember[];
}

function sectionsOf(members: GroupMember[]): Section[] {
  const owners = members.filter((m) => m.role === "owner");
  const others = members.filter((m) => m.role !== "owner");
  return [
    { id: "owner", title: "Comandante", members: owners },
    { id: "online", title: "Online", members: others.filter((m) => m.status !== "offline") },
    { id: "offline", title: "Offline", members: others.filter((m) => m.status === "offline") },
  ];
}

/** A linha de "Entrou em ..." do cartão de perfil. */
function joinedText(member: GroupMember): string {
  return member.joinedAt === null ? "Data de entrada não registrada" : `Na constelação desde ${fullDate(member.joinedAt)} (${relativeTime(member.joinedAt)})`;
}

function statusText(status: MemberStatus): string {
  return STATUS_LABEL[status];
}

/**
 * A lista de membros num painel à direita (como nas referências), visível para todos os membros da constelação: Comandante,
 * Online (inclui quem está em chamada) e Offline, cada pessoa com avatar, bolinha de presença, nome e cargo. Um clique abre o
 * mini-cartão de perfil (banner, status e desde quando está na constelação). No computador fica fixo ao lado da área principal;
 * no celular abre por cima.
 */
export default function MemberSidebar({ group, onClose, onOpenCrew, onManage }: MemberSidebarProps) {
  const { state } = useAuth();
  const selfId = state.status === "authenticated" ? state.user.id : null;
  const { members, error } = useGroupMembers(group.id);
  const [openId, setOpenId] = useState<string | null>(null);
  const sections = useMemo(() => (members ? sectionsOf(members) : []), [members]);

  return (
    <aside
      aria-label="Membros da constelação"
      className="ui-slide-right fixed inset-y-2 right-2 z-30 flex w-64 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-2xl bg-surface-800 panel md:static md:z-10 md:m-3 md:ml-0 md:w-60 md:shrink-0"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-surface-600/50 px-3 py-2.5">
        <UsersIcon className="h-5 w-5 shrink-0 text-gray-300" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">Membros{members ? ` · ${members.length}` : ""}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar lista de membros"
          title="Fechar lista de membros"
          className="rounded px-2 text-xl leading-none text-gray-400 outline-none transition hover:text-white focus-visible:ring-2 focus-visible:ring-accent"
        >
          ×
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {members === null ? (
          error ? (
            <p className="mt-3 px-2 text-sm text-red-400" role="alert">
              {error}
            </p>
          ) : (
            <div className="mt-3 px-2">
              <SkeletonRows count={6} label="Carregando os membros..." />
            </div>
          )
        ) : (
          sections
            .filter((section) => section.members.length > 0)
            .map((section) => (
              <section key={section.id} aria-label={section.title} className="ui-fade">
                <h3 className="mb-1 mt-3 px-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                  {section.title} — {section.members.length}
                </h3>
                <ul className="space-y-0.5">
                  {section.members.map((m) => {
                    const open = openId === m.id;
                    const dim = m.status === "offline";
                    return (
                      <li key={m.id}>
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => setOpenId(open ? null : m.id)}
                          className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <span className={`relative shrink-0 ${dim ? "opacity-60" : ""}`}>
                            <Avatar avatar={m.avatar} name={m.name} frame={m.frame} className="h-8 w-8 text-xs" />
                            <StatusDot status={m.status} />
                          </span>
                          <span className={`min-w-0 flex-1 ${dim ? "opacity-60" : ""}`}>
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-medium">
                                {m.name}
                                {m.realName && (
                                  <span className="font-normal text-gray-400" title="Nome da conta"> ({m.realName})</span>
                                )}
                                {m.id === selfId && <span className="font-normal text-gray-400"> (você)</span>}
                              </span>
                              {m.role === "owner" && <CrownIcon className="h-4 w-4 shrink-0 text-accent-hover" />}
                              <Badge badge={m.badge} compact />
                            </span>
                            {(m.status === "in-call" || m.role === "moderator") && (
                              <span className="block truncate text-xs text-gray-400">
                                {m.role === "moderator" ? "Oficial" : ""}
                                {m.role === "moderator" && m.status === "in-call" ? " · " : ""}
                                {m.status === "in-call" ? "Em chamada" : ""}
                              </span>
                            )}
                          </span>
                        </button>

                        {open && (
                          <div className="mb-1 mt-1">
                            <ProfileCard
                              name={m.name}
                              avatar={m.avatar}
                              banner={m.banner}
                              frame={m.frame}
                              badge={m.badge}
                              role={m.role}
                              subtitle={`${statusText(m.status)}${m.guest ? " · Convidado" : ""}`}
                            />
                            <p className="mt-1 rounded-lg bg-surface-900/50 px-3 py-2 text-xs text-gray-300">{joinedText(m)}</p>
                            {!m.guest && m.id !== selfId && <FriendAction userId={m.id} />}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
        )}
        {members !== null && error && (
          <p role="alert" className="mt-2 px-2 text-xs text-red-400">
            {error}
          </p>
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-surface-600/50 px-3 py-2 text-xs">
        <button type="button" onClick={onOpenCrew} className="rounded text-gray-300 underline outline-none transition hover:text-white focus-visible:ring-2 focus-visible:ring-accent">
          Chamada, banidos e registro
        </button>
        {can(group, "members.manage") && (
          <button type="button" onClick={onManage} className="rounded text-accent-hover underline outline-none transition hover:text-white focus-visible:ring-2 focus-visible:ring-accent">
            Gerenciar membros
          </button>
        )}
      </footer>
    </aside>
  );
}
