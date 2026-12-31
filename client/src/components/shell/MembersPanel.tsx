import { lazy, Suspense, useEffect, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { disconnectMember, muteMember, type Group } from "../../lib/api";
import { can, roleRank } from "../../lib/roles";
import Avatar from "../Avatar";
import FriendAction, { accountIdOf } from "../friends/FriendAction";
import ConfirmButton from "../groups/ConfirmButton";
import ProfileCard from "../profile/ProfileCard";
import RoleTag from "../RoleTag";
import GroupIcon from "../groups/GroupIcon";
import AuditLog from "./AuditLog";
import BansList from "./BansList";
import MembersList from "./MembersList";

const AutomodTab = lazy(() => import("./AutomodTab"));

interface MembersPanelProps {
  /** Constelação vista agora. */
  group: Group | null;
  onClose: () => void;
  /** Consulta a lista de grupos de novo (depois de mudar um cargo ou expulsar alguém). */
  onChanged: () => Promise<void>;
  /** A lista lateral de membros está aberta no computador: este painel abre ao lado dela, não por cima. */
  besideMembers?: boolean;
}

/**
 * A tripulação, num painel flutuante que abre pelo botão do topo (não é uma coluna fixa).
 * Duas abas: quem está em chamada agora (por canal) e a lista completa, com cargos e, para quem pode, gestão.
 */
export default function MembersPanel({ group, onClose, onChanged, besideMembers = false }: MembersPanelProps) {
  const [requestedTab, setTab] = useState<"call" | "all" | "bans" | "audit" | "automod">("call");
  const disconnect = useAsyncAction();
  // Quem está com o cartão de perfil aberto (clique no nome).
  const [openIdentity, setOpenIdentity] = useState<string | null>(null);
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // As abas "Banidos" e "Registro" só existem para quem tem a permissão (se ela some, volta para "Em chamada").
  const tabs = [
    ["call", "Em chamada"],
    ["all", "Todos"],
    ...(group && can(group, "members.ban") ? ([["bans", "Banidos"]] as const) : []),
    ...(group && can(group, "messages.moderate") ? ([["automod", "AutoMod"]] as const) : []),
    ...(group && can(group, "audit.view") ? ([["audit", "Registro"]] as const) : []),
  ] as const;
  const tab = tabs.some(([id]) => id === requestedTab) ? requestedTab : "call";

  const withPeople = group?.channels.filter((c) => c.participants.length > 0) ?? [];
  const total = withPeople.reduce((sum, c) => sum + c.participants.length, 0);

  return (
    <aside
      aria-label="Tripulação"
      className={`ui-pop origin-top-right absolute inset-x-2 top-24 z-30 max-h-[60vh] overflow-y-auto rounded-2xl bg-surface-700 p-4 panel md:inset-x-auto md:top-3 md:w-96 ${besideMembers ? "md:right-[16.5rem]" : "md:right-3"}`}
    >
      <header className="mb-3 flex items-center gap-3">
        {group && <GroupIcon groupId={group.id} icon={group.icon} glyphClassName="h-8 w-8 shrink-0 text-accent-hover" boxClassName="h-9 w-9" />}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">Tripulação{group ? ` de ${group.name}` : ""}</h2>
          {group && <p className="text-xs text-gray-400">{group.memberCount === 1 ? "1 tripulante" : `${group.memberCount} tripulantes`}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar tripulação"
          className="rounded px-2 text-2xl leading-none text-gray-400 transition hover:text-ink"
        >
          ×
        </button>
      </header>

      {group && (
        <div role="tablist" aria-label="Seções da tripulação" className="mb-3 flex flex-wrap gap-1 text-sm">
          {tabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-2.5 py-1 outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                tab === id ? "bg-surface-600 text-ink" : "text-gray-400 hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {!group ? (
        <p className="text-sm text-gray-400">Escolha uma constelação para ver a tripulação.</p>
      ) : tab === "all" ? (
        <MembersList key={group.id} group={group} onChanged={onChanged} />
      ) : tab === "bans" ? (
        <BansList key={group.id} group={group} />
      ) : tab === "automod" ? (
        <Suspense fallback={<p className="text-sm text-gray-400">Carregando...</p>}>
          <AutomodTab key={group.id} group={group} />
        </Suspense>
      ) : tab === "audit" ? (
        <AuditLog key={group.id} group={group} />
      ) : total === 0 ? (
        <p className="text-sm text-gray-400">Ninguém em chamada agora. Entre num canal para chamar o pessoal.</p>
      ) : (
        <>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-400">Em chamada agora · {total}</h3>
          {disconnect.error && (
            <p role="alert" className="mb-2 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
              {disconnect.error}
            </p>
          )}
          <ul className="space-y-3">
            {withPeople.map((channel) => (
              <li key={channel.id}>
                <p className="mb-1 truncate text-xs text-gray-400"># {channel.name}</p>
                <ul className="space-y-1">
                  {channel.participants.map((p) => (
                    <li key={p.identity}>
                      <button
                        type="button"
                        aria-expanded={openIdentity === p.identity}
                        onClick={() => setOpenIdentity(openIdentity === p.identity ? null : p.identity)}
                        className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left text-sm outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <Avatar avatar={p.avatar} name={p.name} frame={p.frame} animateFrame className="h-7 w-7 text-xs" />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        <RoleTag role={p.role} />
                      </button>
                      {openIdentity === p.identity && (
                        <div className="mt-1">
                          <ProfileCard name={p.name} avatar={p.avatar} banner={p.banner} frame={p.frame} badge={p.badge} role={p.role} subtitle={`em # ${channel.name}`} />
                          {accountIdOf(p.identity) && <FriendAction userId={accountIdOf(p.identity)!} />}
                          {group && can(group, "calls.disconnect") && roleRank(group.role) > roleRank(p.role ?? "member") && (
                            <div className="mt-1.5 flex justify-end gap-1">
                              <ConfirmButton
                                label="Mutar para todos"
                                confirmLabel="Mutar para todos?"
                                onConfirm={() =>
                                  void disconnect.run(async () => {
                                    await muteMember(group.id, p.identity.split(".")[0]);
                                  }, "Não foi possível mutar agora.")
                                }
                              />
                              <ConfirmButton
                                label="Tirar da chamada"
                                confirmLabel="Tirar da chamada?"
                                onConfirm={() =>
                                  void disconnect.run(async () => {
                                    await disconnectMember(group.id, p.identity.split(".")[0]);
                                    await onChanged();
                                  }, "Não foi possível tirar da chamada.")
                                }
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      )}
    </aside>
  );
}
