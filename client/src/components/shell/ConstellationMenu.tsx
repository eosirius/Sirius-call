import Presence from "../Presence";
import { useEffect, useState } from "react";
import { deleteChannel, deleteGroup, leaveGroup, type AuthUser, type Group } from "../../lib/api";
import { can } from "../../lib/roles";
import ConfirmButton from "../groups/ConfirmButton";
import NicknameDialog from "../groups/NicknameDialog";
import { BoltIcon, CheckIcon, ChevronDownIcon, CrownIcon, PencilIcon, PlusIcon, UsersIcon } from "../icons";
import RolesDialog from "../roles/RolesDialog";
import ConstellationGlyph from "./ConstellationGlyph";
import GroupIcon from "../groups/GroupIcon";
import { peopleInCall } from "./ConstellationRail";

interface ConstellationMenuProps {
  /** null enquanto carrega. */
  groups: Group[] | null;
  /** Constelação vista agora. */
  viewed: Group | null;
  user: AuthUser;
  onView: (groupId: string) => void;
  onAddGroup: () => void;
  onQuickRoom: () => void;
  onInvite: (group: Group) => void;
  /** Abre "Editar constelação" (nome e foto), só para quem tem a permissão. */
  onEdit: (group: Group) => void;
  /** Abre a tela detalhada de membros, só para quem tem a permissão. */
  onManageMembers: (group: Group) => void;
  /** Consulta a lista de grupos de novo (depois de apagar canal ou grupo, ou de sair). */
  onChanged: () => Promise<void>;
  /**
   * Sem a lista para trocar de constelação (convidar, apagar canais, apagar ou sair, nova constelação e sala rápida continuam).
   * Para quando as constelações já estão à vista (ConstellationRail) e a troca é direta.
   */
  manageOnly?: boolean;
  /**
   * Botão enxuto (só a figura da constelação e a setinha, o nome fica para leitores de tela), para a barra do celular
   * ter tudo numa linha só. O menu abre ancorado ao elemento `relative` mais próximo (o cabeçalho), em vez do botão.
   */
  compact?: boolean;
}

const item =
  "flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-ink";

/**
 * O seletor de constelações (os grupos): mostra a atual e, ao abrir, lista todas, deixa criar ou entrar
 * por convite e reúne a gestão da constelação vista (convidar, apagar canais, apagar ou sair).
 */
export default function ConstellationMenu({ groups, viewed, user, onView, onAddGroup, onQuickRoom, onInvite, onEdit, onManageMembers, onChanged, manageOnly = false, compact = false }: ConstellationMenuProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nicknameFor, setNicknameFor] = useState<Group | null>(null);
  const [rolesFor, setRolesFor] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  function close() {
    setOpen(false);
    setError(null);
  }

  /** Executa uma ação de gestão. Com `closeAfter`, fecha o menu só se deu certo (o erro precisa ficar visível). */
  async function attempt(action: () => Promise<void>, closeAfter = false) {
    setError(null);
    try {
      await action();
      await onChanged();
      if (closeAfter) close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir.");
    }
  }

  return (
    <div className={compact ? "min-w-0" : "relative min-w-0"}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={manageOnly ? "Menu da constelação" : "Trocar de constelação"}
        className={`flex min-w-0 max-w-[14rem] items-center rounded-full bg-surface-700/80 text-sm font-semibold outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-ink sm:max-w-[18rem] ${
          compact ? "gap-1 py-1 pl-1.5 pr-2" : "gap-2 py-1.5 pl-2.5 pr-3"
        }`}
      >
        {viewed ? (
          <GroupIcon groupId={viewed.id} icon={viewed.icon} glyphClassName="h-6 w-6 shrink-0 text-accent-hover" boxClassName="h-7 w-7" />
        ) : (
          <ConstellationGlyph seed="sirius" className="h-6 w-6 shrink-0 text-gray-400" />
        )}
        <span className={compact ? "sr-only" : "truncate"}>{groups === null ? "Carregando..." : (viewed?.name ?? "Sem constelação")}</span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-gray-400" />
      </button>

      <Presence show={open}>
        <>
          <div className="fixed inset-0 z-30" onClick={close} aria-hidden="true" />
          <div role="menu" className="ui-pop absolute left-0 top-full z-40 mt-2 origin-top-left w-[min(20rem,calc(100vw-1rem))] rounded-2xl bg-surface-700 p-2 panel">
            {!manageOnly && (
              <>
                <h2 className="px-2.5 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-gray-400">Constelações</h2>

                {groups !== null && groups.length === 0 && (
                  <p className="px-2.5 pb-2 text-sm text-gray-400">
                    {user.kind === "guest"
                      ? "Convidados não criam constelações, mas podem entrar numa com um convite."
                      : "Você ainda não tem nenhuma. Crie a sua ou entre na de um amigo."}
                  </p>
                )}

                <ul className="max-h-56 space-y-0.5 overflow-y-auto">
                  {(groups ?? []).map((group) => {
                    const selected = group.id === viewed?.id;
                    const online = peopleInCall(group);
                    return (
                      <li key={group.id}>
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          onClick={() => {
                            onView(group.id);
                            close();
                          }}
                          className={`${item} ${selected ? "bg-surface-600" : ""}`}
                        >
                          <GroupIcon groupId={group.id} icon={group.icon} glyphClassName={`h-7 w-7 shrink-0 ${selected ? "text-accent-hover" : "text-gray-300"}`} boxClassName="h-8 w-8" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{group.name}</span>
                            <span className="block truncate text-xs text-gray-400">
                              {online > 0 ? `${online} em chamada` : group.memberCount === 1 ? "1 tripulante" : `${group.memberCount} tripulantes`}
                            </span>
                          </span>
                          {group.welcomePending && <span className="shrink-0 rounded-full bg-accent px-1.5 py-px text-[10px] font-bold leading-none text-surface-900">Novo</span>}
                          {online > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-speaking" aria-label="Há gente em chamada" />}
                          {selected && <CheckIcon className="h-4 w-4 shrink-0 text-accent-hover" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <div className="my-2 h-px bg-surface-600" />
              </>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onAddGroup();
              }}
              className={item}
            >
              <PlusIcon className="h-5 w-5 shrink-0 text-speaking" />
              <span>Nova constelação ou convite</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onQuickRoom();
              }}
              className={item}
            >
              <BoltIcon className="h-5 w-5 shrink-0 text-gray-300" />
              <span>Sala rápida</span>
            </button>

            {viewed && (
              <>
                <div className="my-2 h-px bg-surface-600" />
                <h2 className="truncate px-2.5 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-gray-400">{viewed.name}</h2>

                {can(viewed, "invites.manage") && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onInvite(viewed);
                    }}
                    className={item}
                  >
                    <UsersIcon className="h-5 w-5 shrink-0 text-gray-300" />
                    <span>Convidar amigos</span>
                  </button>
                )}

                {can(viewed, "group.edit") && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onEdit(viewed);
                    }}
                    className={item}
                  >
                    <PencilIcon className="h-5 w-5 shrink-0 text-gray-300" />
                    <span>Editar nome e foto</span>
                  </button>
                )}

                {user.kind !== "guest" && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      setNicknameFor(viewed);
                    }}
                    className={item}
                  >
                    <PencilIcon className="h-5 w-5 shrink-0 text-gray-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">Apelido nesta constelação</span>
                      {viewed.nickname && <span className="block truncate text-xs text-gray-400">{viewed.nickname}</span>}
                    </span>
                  </button>
                )}

                {can(viewed, "members.manage") && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onManageMembers(viewed);
                    }}
                    className={item}
                  >
                    <UsersIcon className="h-5 w-5 shrink-0 text-gray-300" />
                    <span>Membros (gestão)</span>
                  </button>
                )}

                {can(viewed, "roles.manage") && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      setRolesFor(viewed.id);
                    }}
                    className={item}
                  >
                    <CrownIcon className="h-5 w-5 shrink-0 text-gray-300" />
                    <span>Cargos</span>
                  </button>
                )}

                {can(viewed, "channels.delete") && viewed.channels.length > 1 && (
                  <>
                    <p className="px-2.5 pt-2 text-xs text-gray-400">Apagar canais</p>
                    <ul className="px-2.5 py-1" aria-label="Canais da constelação">
                      {viewed.channels.map((channel) => (
                        <li key={channel.id} className="flex items-center justify-between gap-2 py-0.5 text-sm text-gray-300">
                          <span className="truncate">{channel.name}</span>
                          <ConfirmButton
                            label="Apagar"
                            confirmLabel="Apagar?"
                            onConfirm={() => void attempt(() => deleteChannel(viewed.id, channel.id))}
                          />
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {can(viewed, "group.delete") && (
                  <div className="px-2.5 py-1">
                    <ConfirmButton
                      label="Apagar constelação"
                      confirmLabel="Clique de novo para apagar"
                      onConfirm={() => void attempt(() => deleteGroup(viewed.id), true)}
                    />
                  </div>
                )}

                {viewed.role !== "owner" && (
                  <div className="px-2.5 py-1">
                    <ConfirmButton
                      label="Sair da constelação"
                      confirmLabel="Clique de novo para sair"
                      onConfirm={() => void attempt(() => leaveGroup(viewed.id), true)}
                    />
                  </div>
                )}
              </>
            )}

            {error && (
              <p role="alert" className="mt-1 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {error}
              </p>
            )}
          </div>
        </>
      </Presence>

      {nicknameFor && <NicknameDialog group={nicknameFor} accountName={user.displayName} onClose={() => setNicknameFor(null)} onSaved={onChanged} />}
      {rolesFor && viewed && viewed.id === rolesFor && <RolesDialog group={viewed} onClose={() => setRolesFor(null)} onChanged={onChanged} />}
    </div>
  );
}
