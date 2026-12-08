import { useCallback, useEffect, useState } from "react";
import InviteDialog from "../components/invites/InviteDialog";
import AddGroupDialog from "../components/lobby/AddGroupDialog";
import ChannelSidebar from "../components/lobby/ChannelSidebar";
import GroupRail from "../components/lobby/GroupRail";
import LobbyHome from "../components/lobby/LobbyHome";
import QuickRoomDialog from "../components/lobby/QuickRoomDialog";
import SettingsDialog from "../components/settings/SettingsDialog";
import type { SettingsTabId } from "../components/settings/settingsTabs";
import Toast from "../components/Toast";
import { useAsyncAction } from "../hooks/useAsyncAction";
import { useAuth } from "../hooks/useAuth";
import { useGroups } from "../hooks/useGroups";
import { useToast } from "../hooks/useToast";
import { fetchToken, joinInvite, type AuthUser, type Group, type JoinTarget, type Session } from "../lib/api";
import { clearPendingInvite, getPendingInvite } from "../lib/invites/pending";

interface JoinPageProps {
  user: AuthUser;
  onJoin: (session: Session) => void;
}

/**
 * Lobby em tela cheia, no estilo do Discord:
 * faixa de grupos | barra de canais (com o seu usuário no rodapé) | área principal.
 */
export default function JoinPage({ user, onJoin }: JoinPageProps) {
  const { logout } = useAuth();
  const { groups, refresh } = useGroups();
  const { loading, error, run } = useAsyncAction();
  const { toast, show } = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addingGroup, setAddingGroup] = useState(false);
  const [invitingTo, setInvitingTo] = useState<Group | null>(null);
  const [quickRoomOpen, setQuickRoomOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("audio-video");

  // Erros de entrada na sala aparecem como aviso passageiro.
  useEffect(() => {
    if (error) show(error, "error");
  }, [error, show]);

  // Se nada foi escolhido (ou o grupo escolhido sumiu), mostra o primeiro.
  const selected = groups?.find((g) => g.id === selectedId) ?? groups?.[0] ?? null;

  function openSettings(tab?: SettingsTabId) {
    if (tab) setSettingsTab(tab);
    setSettingsOpen(true);
  }

  function join(target: JoinTarget) {
    if (loading) return;
    void run(async () => onJoin(await fetchToken(target)), "Não foi possível entrar na sala.");
  }

  /** Entra num grupo com um convite, seleciona o grupo e avisa. Lança erro se o convite não valer. */
  const acceptInvite = useCallback(
    async (code: string) => {
      const { group, alreadyMember } = await joinInvite(code);
      setSelectedId(group.id);
      await refresh();
      show(alreadyMember ? `Você já está em ${group.name}.` : `Você entrou em ${group.name}!`);
    },
    [refresh, show]
  );

  // Quem chegou por um link de convite já cai no grupo ao entrar. O código é apagado na hora de ler:
  // assim ele só é usado uma vez, mesmo que o React rode este efeito duas vezes em desenvolvimento.
  useEffect(() => {
    const code = getPendingInvite();
    if (!code) return;
    clearPendingInvite();
    acceptInvite(code).catch((err: unknown) => {
      show(err instanceof Error ? err.message : "Não foi possível entrar com este convite.", "error");
    });
  }, [acceptInvite, show]);

  return (
    <div className="flex h-full overflow-hidden md:gap-2 md:p-2">
      <GroupRail
        groups={groups}
        selectedId={selected?.id ?? null}
        onSelect={setSelectedId}
        onAddGroup={() => setAddingGroup(true)}
        onOpenQuickRoom={() => setQuickRoomOpen(true)}
      />

      <ChannelSidebar
        group={selected}
        user={user}
        disabled={loading}
        onJoinChannel={(channel) => join({ kind: "channel", channelId: channel.id })}
        onChanged={refresh}
        onInvite={setInvitingTo}
        onOpenSettings={openSettings}
        onLogout={() => void logout()}
      />

      <LobbyHome user={user} groups={groups} selected={selected} onOpenQuickRoom={() => setQuickRoomOpen(true)} />

      <Toast toast={toast} />

      {addingGroup && (
        <AddGroupDialog
          canCreate={user.kind === "user"}
          onClose={() => setAddingGroup(false)}
          onCreated={async (groupId) => {
            setSelectedId(groupId);
            await refresh();
          }}
          onJoinCode={acceptInvite}
        />
      )}

      {invitingTo && <InviteDialog group={invitingTo} onClose={() => setInvitingTo(null)} />}

      {quickRoomOpen && (
        <QuickRoomDialog
          disabled={loading}
          onClose={() => setQuickRoomOpen(false)}
          onJoin={(room) => join({ kind: "room", room })}
        />
      )}

      <SettingsDialog
        open={settingsOpen}
        tab={settingsTab}
        onTabChange={setSettingsTab}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
