import { clearLeaving } from "../lib/motion/ui";
import { useEffect, useState } from "react";
import LobbyHome from "../components/lobby/LobbyHome";
import SettingsDialog from "../components/settings/LazySettingsDialog";
import type { SettingsTabId } from "../components/settings/settingsTabs";
import AppFrame, { type ChatSlot, type FrameActions } from "../components/shell/AppFrame";
import LobbyDock from "../components/shell/LobbyDock";
import Toast from "../components/Toast";
import { useAsyncAction } from "../hooks/useAsyncAction";
import { useAuth } from "../hooks/useAuth";
import { useGroups } from "../hooks/useGroups";
import { useGroupView } from "../hooks/useGroupView";
import { useToast } from "../hooks/useToast";
import { fetchToken, type AuthUser, type JoinTarget, type Session } from "../lib/api";
import { clearPendingInvite, getPendingInvite } from "../lib/invites/pending";

interface JoinPageProps {
  user: AuthUser;
  onJoin: (session: Session) => void;
  /** Aviso a mostrar ao abrir (ex.: você foi removido da chamada). */
  notice?: string | null;
  /** Chamado depois de mostrar o aviso, para ele não voltar a aparecer. */
  onNoticeShown?: () => void;
}

/**
 * Lobby em tela cheia: o horizonte no alto (constelações e canais), a tela de boas-vindas no meio
 * (com os canais da constelação em cartões) e o dock flutuante embaixo.
 */
export default function JoinPage({ user, onJoin, notice, onNoticeShown }: JoinPageProps) {
  const { logout } = useAuth();
  // Vindo de uma chamada, o app estava esmaecido (fadeOutApp); o lobby entra com fade.
  useEffect(() => clearLeaving(), []);
  const { groups, refresh } = useGroups();
  const { loading, error, run } = useAsyncAction();
  const { toast, show } = useToast();
  const { viewed, setViewGroupId, acceptInvite } = useGroupView(groups, refresh, show);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("audio-video");

  // Aviso que veio da chamada (removido por alguém da tripulação).
  useEffect(() => {
    if (!notice) return;
    show(notice, "error");
    onNoticeShown?.();
  }, [notice, onNoticeShown, show]);

  // Erros de entrada na sala aparecem como aviso passageiro.
  useEffect(() => {
    if (error) show(error, "error");
  }, [error, show]);

  function openSettings(tab?: SettingsTabId) {
    // Sem aba definida (engrenagem da barra lateral), abre as configurações gerais (Perfil). A chamada pede "audio-video" ou "screen".
    setSettingsTab(tab ?? "profile");
    setSettingsOpen(true);
  }

  function join(target: JoinTarget) {
    if (loading) return;
    void run(async () => onJoin(await fetchToken(target)), "Não foi possível entrar na sala.");
  }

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
    <>
      <AppFrame
        user={user}
        groups={groups}
        viewed={viewed}
        busy={loading}
        onView={setViewGroupId}
        refresh={refresh}
        acceptInvite={acceptInvite}
        onJoinChannel={(channel) => join({ kind: "channel", channelId: channel.id })}
        onJoinQuickRoom={(room) => join({ kind: "room", room })}
        onOpenSettings={openSettings}
        onLogout={() => void logout()}
        dock={(actions: FrameActions) => <LobbyDock user={user} actions={actions} onOpenSettings={openSettings} onLogout={() => void logout()} />}
      >
        {(actions: FrameActions, chat: ChatSlot) =>
          chat.panel ?? (
          <LobbyHome
            user={user}
            groups={groups}
            viewed={viewed}
            busy={loading}
            onJoinChannel={(channel) => join({ kind: "channel", channelId: channel.id })}
            onAddGroup={actions.openAddGroup}
            onQuickRoom={actions.openQuickRoom}
          />
          )
        }
      </AppFrame>

      <Toast toast={toast} />

      <SettingsDialog
        open={settingsOpen}
        tab={settingsTab}
        onTabChange={setSettingsTab}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
}
