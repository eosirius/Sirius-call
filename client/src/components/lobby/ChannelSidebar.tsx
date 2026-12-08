import { useState } from "react";
import {
  createChannel,
  deleteChannel,
  deleteGroup,
  leaveGroup,
  type AuthUser,
  type Channel,
  type Group,
  type Participant,
} from "../../lib/api";
import ChannelRow from "../groups/ChannelRow";
import ConfirmButton from "../groups/ConfirmButton";
import InlineCreateForm from "../groups/InlineCreateForm";
import Avatar from "../Avatar";
import { ChevronDownIcon, PlusIcon } from "../icons";
import Logo from "../Logo";
import type { SettingsTabId } from "../settings/settingsTabs";
import UserFooter from "./UserFooter";

interface ChannelSidebarProps {
  /** Grupo selecionado (null quando a pessoa ainda não tem grupos). */
  group: Group | null;
  user: AuthUser;
  /** Desativa os botões de entrar enquanto uma entrada está em andamento. */
  disabled: boolean;
  /** Sala (LiveKit) da chamada em que estou, para destacar o canal. Ausente no lobby. */
  currentRoom?: string;
  /** Sala rápida em que estou (não pertence a nenhum grupo). Só dentro da chamada. */
  quickRoom?: { name: string; participants: Participant[] };
  /** true (lobby): ocupa a largura toda no celular. false (chamada): largura fixa ao lado da sala. */
  fill?: boolean;
  onJoinChannel: (channel: Channel) => void;
  /** Pede para a lista de grupos ser consultada de novo (depois de criar, apagar ou sair). */
  onChanged: () => Promise<void>;
  /** Abre a janela de convites (só o dono vê o atalho). */
  onInvite?: (group: Group) => void;
  onOpenSettings: (tab?: SettingsTabId) => void;
  /** Sem isso o rodapé não mostra o botão Sair. */
  onLogout?: () => void;
}

const menuItem = "w-full rounded px-2 py-2 text-left text-xs transition";

/** Barra ao lado da faixa de grupos: nome do grupo, canais de voz com quem está neles e o rodapé do usuário. */
export default function ChannelSidebar({
  group,
  user,
  disabled,
  currentRoom,
  quickRoom,
  fill = true,
  onJoinChannel,
  onChanged,
  onInvite,
  onOpenSettings,
  onLogout,
}: ChannelSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function attempt(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir.");
    }
  }

  const headerClass =
    "flex h-12 w-full shrink-0 items-center justify-between gap-2 border-b border-surface-900 px-4 font-semibold shadow-sm";
  const canInvite = group?.isOwner === true && onInvite !== undefined;

  function startInvite() {
    if (group && onInvite) onInvite(group);
  }

  return (
    <aside
      aria-label="Canais"
      className={`flex flex-col bg-surface-800 md:overflow-hidden md:rounded-2xl md:bg-surface-800/75 md:panel ${fill ? "min-w-0 flex-1 md:w-60 md:flex-none" : "w-60 shrink-0"}`}
    >
      {group ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={`${headerClass} transition hover:bg-surface-700`}
          >
            <span className="truncate">{group.name}</span>
            <ChevronDownIcon className="h-4 w-4 shrink-0" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden="true" />
              <div role="menu" className="absolute left-2 right-2 top-12 z-20 space-y-0.5 rounded bg-surface-900 p-1 shadow-xl">
                {group.isOwner ? (
                  <>
                    {canInvite && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          startInvite();
                        }}
                        className={`${menuItem} font-medium text-gray-200 hover:bg-surface-700`}
                      >
                        Convidar amigos
                      </button>
                    )}
                    <ConfirmButton
                      label="Apagar grupo"
                      confirmLabel="Clique de novo para apagar"
                      className="w-full py-2 text-left"
                      onConfirm={() => {
                        setMenuOpen(false);
                        void attempt(() => deleteGroup(group.id));
                      }}
                    />
                  </>
                ) : (
                  <ConfirmButton
                    label="Sair do grupo"
                    confirmLabel="Clique de novo para sair"
                    className="w-full py-2 text-left"
                    onConfirm={() => {
                      setMenuOpen(false);
                      void attempt(() => leaveGroup(group.id));
                    }}
                  />
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={headerClass}>
          <Logo />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 py-3">
        {group ? (
          <>
            <div className="mb-1 flex items-center justify-between px-2">
              <h2 className="text-xs font-semibold uppercase text-gray-400">Canais de voz</h2>
              {group.isOwner && (
                <button
                  type="button"
                  onClick={() => setCreating((open) => !open)}
                  aria-label="Criar canal de voz"
                  aria-expanded={creating}
                  title="Criar canal de voz"
                  className="rounded p-0.5 text-gray-400 transition hover:text-white"
                >
                  <PlusIcon className="h-4 w-4" />
                </button>
              )}
            </div>

            {creating && group.isOwner && (
              <div className="mb-2 px-1">
                <InlineCreateForm
                  autoFocus
                  label="Nome do novo canal"
                  placeholder="Novo canal"
                  buttonLabel="Criar"
                  onCreate={async (name) => {
                    await createChannel(group.id, name);
                    await onChanged();
                    setCreating(false);
                  }}
                />
              </div>
            )}

            <ul className="space-y-0.5">
              {group.channels.map((channel) => (
                <ChannelRow
                  key={channel.id}
                  channel={channel}
                  current={currentRoom !== undefined && channel.room === currentRoom}
                  disabled={disabled}
                  onJoin={onJoinChannel}
                  onDelete={group.isOwner ? (c) => void attempt(() => deleteChannel(group.id, c.id)) : undefined}
                  canDelete={group.channels.length > 1}
                />
              ))}
            </ul>

            {canInvite && (
              <button
                type="button"
                onClick={startInvite}
                className="mt-3 w-full rounded border border-dashed border-surface-600 px-3 py-2 text-sm text-gray-300 transition hover:border-accent hover:text-accent-hover"
              >
                Convidar amigos
              </button>
            )}

            {error && (
              <p role="alert" className="mt-2 rounded bg-red-500/10 px-3 py-2 text-sm text-red-400">
                {error}
              </p>
            )}
          </>
        ) : (
          !quickRoom && (
            <p className="px-2 text-sm text-gray-400">
              {user.kind === "guest"
                ? "Convidados não têm grupos próprios. Entre num grupo com um convite (+ na faixa à esquerda) ou use a sala rápida (⚡)."
                : "Crie seu primeiro grupo ou entre no de um amigo com o botão + na faixa à esquerda."}
            </p>
          )
        )}

        {quickRoom && (
          <section aria-label="Sala rápida atual" className={group ? "mt-4" : ""}>
            <h2 className="mb-1 px-2 text-xs font-semibold uppercase text-gray-400">Sala rápida</h2>
            <div className="rounded bg-surface-600 px-3 py-2">
              <p className="truncate font-medium"># {quickRoom.name}</p>
              <ul className="mt-1 space-y-0.5 text-sm text-gray-300">
                {quickRoom.participants.map((p) => (
                  <li key={p.identity} className="flex items-center gap-2 truncate">
                    <Avatar avatar={p.avatar} name={p.name} className="h-5 w-5 text-[10px]" />
                    <span className="truncate">{p.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </div>

      <UserFooter user={user} onOpenSettings={onOpenSettings} onLogout={onLogout} />
    </aside>
  );
}
