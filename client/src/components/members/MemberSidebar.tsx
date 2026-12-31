import SkeletonRows from "../Skeleton";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useFriends } from "../../hooks/useFriends";
import Presence from "../Presence";
import MemberHoverCard, { type HoverTarget } from "./MemberHoverCard";
import { useGroupMembers } from "../../hooks/useGroupMembers";
import type { Channel, CustomRole, Group, GroupMember, MemberStatus } from "../../lib/api";
import CallInviteButton from "./CallInviteButton";
import { fullDate, relativeTime } from "../../lib/groups/memberFormat";
import { can, roleTextClass } from "../../lib/roles";
import Avatar from "../Avatar";
import Badge from "../Badge";
import { formatCustomStatus } from "../../lib/customStatus";
import StatusDot, { STATUS_LABEL } from "../friends/StatusDot";
import FriendAction from "../friends/FriendAction";
import { TimeoutBadge } from "./TimeoutControl";
import { isBirthdayToday } from "../../lib/birthday";
import ProfileCard from "../profile/ProfileCard";
import { CrownIcon, MessageIcon, UsersIcon } from "../icons";

interface MemberSidebarProps {
  group: Group;
  onClose: () => void;
  /** Abre o painel de tripulação com as abas (em chamada, banidos, registro). */
  onOpenCrew: () => void;
  /** Abre a tela detalhada de membros (só quem tem a permissão). */
  onManage: () => void;
  /** Abre a conversa direta com um membro; com `text`, manda antes essa mensagem (solicitação de mensagem, se não são amigos). */
  onMessage: (person: { id: string; name: string }, text?: string) => Promise<void>;
  /** O canal de voz em que estou agora (só dentro de uma chamada desta constelação): habilita "Chamar para #canal". */
  callChannel?: Channel | null;
}

/** Cada seção da lista: o título, os membros e o número. */
interface Section {
  id: string;
  title: string;
  /** Cor do cargo que dá nome à seção (cargos "exibidos separadamente"). */
  color?: string | null;
  members: GroupMember[];
}

/**
 * Comandante primeiro; depois um grupo para cada cargo marcado "exibir separadamente" (do mais alto ao mais baixo; cada pessoa
 * entra só no grupo do cargo mais alto dela, e só aparece ali quem está online); por fim Online e Offline.
 */
function sectionsOf(members: GroupMember[], roles: CustomRole[]): Section[] {
  const owners = members.filter((m) => m.role === "owner");
  const placed = new Set(owners.map((m) => m.id));
  const sections: Section[] = [{ id: "owner", title: "Comandante", members: owners }];
  for (const role of roles.filter((r) => r.hoist)) {
    const here = members.filter((m) => !placed.has(m.id) && m.status !== "offline" && highest(m, roles, true) === role.id);
    here.forEach((m) => placed.add(m.id));
    sections.push({ id: `role:${role.id}`, title: `${role.icon ? `${role.icon} ` : ""}${role.name}`, color: role.color, members: here });
  }
  const others = members.filter((m) => !placed.has(m.id));
  sections.push({ id: "online", title: "Online", members: others.filter((m) => m.status !== "offline") });
  sections.push({ id: "offline", title: "Offline", members: others.filter((m) => m.status === "offline") });
  return sections;
}

/** O cargo personalizado mais alto de uma pessoa (só entre os "exibidos separadamente" quando `hoistOnly`). */
function highest(member: GroupMember, roles: CustomRole[], hoistOnly = false): string | null {
  return roles.find((r) => member.roleIds.includes(r.id) && (!hoistOnly || r.hoist))?.id ?? null;
}

/** A cor do nome de alguém: a do cargo mais alto que tem cor. */
function nameTone(member: GroupMember, roles: CustomRole[]): string {
  return roleTextClass(roles.find((r) => member.roleIds.includes(r.id) && r.color)?.color);
}

/** Os cargos de uma pessoa em texto pequeno e colorido (com o ícone, se o cargo tem). */
function MemberRoles({ ids, roles }: { ids: string[]; roles: CustomRole[] }) {
  const mine = roles.filter((r) => ids.includes(r.id));
  if (mine.length === 0) return null;
  return (
    <span className="block truncate text-xs">
      {mine.map((r, i) => (
        <span key={r.id} className={roleTextClass(r.color) || "text-gray-400"}>
          {i > 0 ? " · " : ""}
          {r.icon ? `${r.icon} ` : ""}
          {r.name}
        </span>
      ))}
    </span>
  );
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
export default function MemberSidebar({ group, onClose, onOpenCrew, onManage, onMessage, callChannel = null }: MemberSidebarProps) {
  const { state } = useAuth();
  const selfId = state.status === "authenticated" ? state.user.id : null;
  const { members, error } = useGroupMembers(group.id);
  const [openId, setOpenId] = useState<string | null>(null);
  const sections = useMemo(() => (members ? sectionsOf(members, group.roles) : []), [members, group.roles]);
  const friends = useFriends();
  // Quem já está na chamada em que estou não precisa ser chamado (identidade do LiveKit = id da pessoa + "." + sufixo).
  const inMyCall = useMemo(() => new Set((callChannel?.participants ?? []).map((p) => p.identity.split(".")[0])), [callChannel]);
  const isAccount = state.status === "authenticated" && state.user.kind === "user";
  const inviteFor = (m: GroupMember): { groupId: string; channel: { id: string; name: string } } | null =>
    callChannel && isAccount && m.id !== selfId && !inMyCall.has(m.id) ? { groupId: group.id, channel: { id: callChannel.id, name: callChannel.name } } : null;

  // Cartão ao passar o mouse: abre depois de um instante (não pisca ao cruzar a lista) e fica enquanto o mouse está na linha ou nele.
  const [hover, setHover] = useState<HoverTarget | null>(null);
  const showTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(showTimer.current);
      clearTimeout(hideTimer.current);
    },
    []
  );
  useEffect(() => {
    if (!hover) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setHover(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hover]);

  function targetOf(m: GroupMember, row: HTMLElement): HoverTarget {
    const r = row.getBoundingClientRect();
    return {
      id: m.id,
      name: m.name,
      avatar: m.avatar,
      banner: m.banner,
      frame: m.frame,
      badge: m.badge,
      role: m.role,
      subtitle: `${statusText(m.status)}${m.guest ? " · Convidado" : ""}`,
      joined: joinedText(m),
      bio: m.bio ?? null,
      birthday: m.birthday ?? null,
      rect: { top: r.top, left: r.left, bottom: r.bottom },
      canMessage: friends.enabled && !m.guest && m.id !== selfId,
      isFriend: friends.overview?.friends.some((f) => f.id === m.id) ?? false,
      callInvite: inviteFor(m),
    };
  }
  function scheduleShow(m: GroupMember, row: HTMLElement) {
    clearTimeout(hideTimer.current);
    clearTimeout(showTimer.current);
    showTimer.current = setTimeout(() => setHover(targetOf(m, row)), hover ? 60 : 280);
  }
  function scheduleHide() {
    clearTimeout(showTimer.current);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setHover(null), 180);
  }
  function keepOpen() {
    clearTimeout(hideTimer.current);
  }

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
          className="rounded px-2 text-xl leading-none text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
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
                <h3 className={`mb-1 mt-3 px-2 text-xs font-semibold uppercase tracking-wide ${section.color ? roleTextClass(section.color) : "text-gray-400"}`}>
                  {section.title} — {section.members.length}
                </h3>
                <ul className="space-y-0.5">
                  {section.members.map((m) => {
                    const open = openId === m.id;
                    const dim = m.status === "offline";
                    const canMessage = friends.enabled && !m.guest && m.id !== selfId;
                    return (
                      <li
                        key={m.id}
                        className="group relative"
                        onMouseEnter={(e) => !open && scheduleShow(m, e.currentTarget)}
                        onMouseLeave={scheduleHide}
                        onFocus={(e) => !open && scheduleShow(m, e.currentTarget)}
                        onBlur={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) scheduleHide();
                        }}
                      >
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => {
                            setHover(null);
                            setOpenId(open ? null : m.id);
                          }}
                          className={`flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent ${hover?.id === m.id ? "bg-surface-700" : ""} ${canMessage ? "pr-9" : ""}`}
                        >
                          <span className={`relative shrink-0 ${dim ? "opacity-60" : ""}`}>
                            <Avatar avatar={m.avatar} name={m.name} frame={m.frame} className="h-8 w-8 text-xs" />
                            <StatusDot status={m.status} />
                          </span>
                          <span className={`min-w-0 flex-1 ${dim ? "opacity-60" : ""}`}>
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className={`truncate font-medium ${nameTone(m, group.roles)}`}>
                                {m.name}
                                {m.realName && (
                                  <span className="font-normal text-gray-400" title="Nome da conta"> ({m.realName})</span>
                                )}
                                {m.id === selfId && <span className="font-normal text-gray-400"> (você)</span>}
                              </span>
                              {m.role === "owner" && <CrownIcon className="h-4 w-4 shrink-0 text-accent-hover" />}
                              <Badge badge={m.badge} compact />
                              {isBirthdayToday(m.birthday) && (
                                <span role="img" aria-label="Faz aniversário hoje" title="Faz aniversário hoje!" className="shrink-0 text-sm leading-none">
                                  🎂
                                </span>
                              )}
                              <TimeoutBadge until={m.timeoutUntil} />
                            </span>
                            {(m.status === "in-call" || m.status === "idle" || m.status === "dnd" || m.role === "moderator") && (
                              <span className="block truncate text-xs text-gray-400">
                                {[m.role === "moderator" ? "Oficial" : "", m.status === "in-call" || m.status === "idle" || m.status === "dnd" ? STATUS_LABEL[m.status] : ""].filter(Boolean).join(" · ")}
                              </span>
                            )}
                            {m.customStatus && (
                              <span className="block truncate text-xs text-gray-400" title={formatCustomStatus(m.customStatus)}>
                                {formatCustomStatus(m.customStatus)}
                              </span>
                            )}
                            {m.roleIds.length > 0 && <MemberRoles ids={m.roleIds} roles={group.roles} />}
                          </span>
                        </button>
                        {canMessage && (
                          <button
                            type="button"
                            onClick={() => {
                              setHover(null);
                              void onMessage({ id: m.id, name: m.name });
                            }}
                            aria-label={`Mandar mensagem para ${m.name}`}
                            title="Mandar mensagem"
                            className="absolute right-1.5 top-1/2 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md bg-surface-600 text-gray-200 outline-none transition hover:text-ink focus-visible:flex focus-visible:ring-2 focus-visible:ring-accent group-hover:flex group-focus-within:flex [@media(hover:none)]:flex"
                          >
                            <MessageIcon className="h-4 w-4" />
                          </button>
                        )}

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
                            {(() => {
                              const invite = inviteFor(m);
                              return invite && <CallInviteButton className="mt-1" groupId={invite.groupId} channel={invite.channel} person={{ id: m.id, name: m.name }} />;
                            })()}
                            {!m.guest && m.id !== selfId && <FriendAction userId={m.id} />}
                            {canMessage && (
                              <button
                                type="button"
                                onClick={() => void onMessage({ id: m.id, name: m.name })}
                                className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-surface-600 px-3 py-1.5 text-sm font-medium text-gray-100 outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent"
                              >
                                <MessageIcon className="h-4 w-4" />
                                Mandar mensagem
                              </button>
                            )}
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
        <button type="button" onClick={onOpenCrew} className="rounded text-gray-300 underline outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
          Chamada, banidos e registro
        </button>
        {can(group, "members.manage") && (
          <button type="button" onClick={onManage} className="rounded text-accent-hover underline outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
            Gerenciar membros
          </button>
        )}
      </footer>

      <Presence show={hover !== null && hover.canMessage !== undefined}>
        {hover && (
          <MemberHoverCard
            target={hover}
            onEnter={keepOpen}
            onLeave={scheduleHide}
            onSend={async (text) => {
              await onMessage({ id: hover.id, name: hover.name }, text);
              setHover(null);
            }}
            onOpenChat={() => {
              void onMessage({ id: hover.id, name: hover.name });
              setHover(null);
            }}
          />
        )}
      </Presence>
    </aside>
  );
}
