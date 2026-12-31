import { useState, type ReactNode } from "react";
import { useParticipants } from "@livekit/components-react";
import { useCallWakeLock } from "../../hooks/useCallWakeLock";
import { useGroups } from "../../hooks/useGroups";
import { useGroupView } from "../../hooks/useGroupView";
import { useMetadataRevision } from "../../hooks/useMetadataRevision";
import { useToast } from "../../hooks/useToast";
import { avatarFromMetadata } from "../../lib/avatars/descriptor";
import { isPhoneScreenIdentity } from "../../lib/phoneScreen";
import { bannerFromMetadata } from "../../lib/banners/catalog";
import { badgeFromMetadata } from "../../lib/badges/catalog";
import { frameFromMetadata } from "../../lib/frames/catalog";
import type { AuthUser, Group, JoinTarget, Session } from "../../lib/api";
import type { SettingsTabId } from "../settings/settingsTabs";
import { useChat } from "../../hooks/useChat";
import { callChatChannelIds } from "../../lib/channels";
import { useIsDesktop } from "../../hooks/useIsDesktop";
import AppFrame, { type ChatSlot, type FrameActions } from "../shell/AppFrame";
import Toast from "../Toast";
import { CallGroupContext } from "../../contexts/callGroupContext";
import ReconnectNotice from "./ReconnectNotice";
import StageProvider from "./StageProvider";

/** O id do canal a partir do nome da sala ("ch:abc" -> "abc"); salas rápidas não têm canal (null). */
export function channelIdOfRoom(room: string): string | null {
  return room.startsWith("ch:") ? room.slice(3) : null;
}

interface CallFrameProps {
  session: Session;
  user: AuthUser;
  onSwitch: (target: JoinTarget) => Promise<void>;
  onOpenSettings: (tab?: SettingsTabId) => void;
  /** O dock com os controles da chamada. */
  dock: (actions: FrameActions) => ReactNode;
  /** A sala em si (grade de participantes, tela compartilhada...). Recebe o chat aberto, para colocá-lo ao lado ou no lugar da sala. */
  children: (chat: ChatSlot) => ReactNode;
}

/**
 * O mesmo quadro do lobby (constelações e canais no alto, dock embaixo) em volta da chamada.
 * Precisa ficar dentro do <LiveKitRoom>: quem está no canal atual vem ao vivo da sala.
 */
export default function CallFrame({ session, user, onSwitch, onOpenSettings, dock, children }: CallFrameProps) {
  const { groups, refresh } = useGroups();
  // A tela do aparelho não apaga sozinha durante a chamada.
  useCallWakeLock();
  const liveParticipants = useParticipants();
  // Redesenha quando alguém troca de avatar durante a chamada.
  useMetadataRevision();
  const { toast, show } = useToast();
  const { viewed, setViewGroupId, acceptInvite } = useGroupView(groups, refresh, show, session.room);
  const [switching, setSwitching] = useState(false);
  const { openChannelId } = useChat();
  // O chat do canal em que estou aparece ao lado da chamada; o de outro canal toma o lugar dela (a chamada continua).
  // (com um texto vinculado ao canal de voz, o chat dele também fica ao lado da chamada)
  const roomChannelId = channelIdOfRoom(session.room);
  // No celular o chat da chamada ocupa a tela (a chamada segue ativa por trás): o botão de fechar volta para ela.
  const isDesktop = useIsDesktop();
  const chatIsHere = openChannelId !== null && roomChannelId !== null && callChatChannelIds(groups?.find((g) => g.channels.some((c) => c.id === roomChannelId)), roomChannelId).includes(openChannelId);

  // Na sala atual usamos a lista ao vivo do LiveKit, que é mais rápida que a consulta ao servidor.
  const live = liveParticipants.filter((p) => !isPhoneScreenIdentity(p.identity)).map((p) => ({
    identity: p.identity,
    name: (p.name || p.identity) + (p.isLocal ? " (você)" : ""),
    avatar: avatarFromMetadata(p.metadata),
    banner: bannerFromMetadata(p.metadata),
    frame: frameFromMetadata(p.metadata),
    badge: badgeFromMetadata(p.metadata),
  }));
  const withLive = (group: Group): Group => ({
    ...group,
    channels: group.channels.map((c) => (c.room === session.room ? { ...c, participants: live } : c)),
  });
  const inQuickRoom = session.subtitle === null;
  // A constelação do canal em que estou (para os controles de mutar para todos).
  const callGroup = groups?.find((g) => g.channels.some((c) => c.room === session.room)) ?? null;
  // O canal em que estou (para o palco: tópico, fila e quem fala).
  const callChannel = callGroup?.channels.find((c) => c.room === session.room) ?? null;

  async function goTo(target: JoinTarget) {
    if (switching) return;
    setSwitching(true);
    try {
      await onSwitch(target);
    } finally {
      setSwitching(false);
    }
  }

  return (
    <CallGroupContext.Provider value={callGroup}>
      <StageProvider group={callGroup} channel={callChannel} refresh={refresh} onNotice={show}>
      <AppFrame
        user={user}
        groups={groups ? groups.map(withLive) : null}
        viewed={viewed ? withLive(viewed) : null}
        currentRoom={session.room}
        quickRoom={inQuickRoom ? { name: session.title.replace(/^#\s*/, ""), participants: live } : undefined}
        busy={switching}
        onView={setViewGroupId}
        refresh={refresh}
        acceptInvite={acceptInvite}
        onJoinChannel={(channel) => void goTo({ kind: "channel", channelId: channel.id })}
        onJoinQuickRoom={(room) => void goTo({ kind: "room", room })}
        onOpenSettings={onOpenSettings}
        chatLayout={chatIsHere ? "side" : "full"}
        chatCloseLabel={chatIsHere && isDesktop ? "Fechar chat" : "Voltar à chamada"}
        dock={dock}
      >
        {(_actions: FrameActions, chat: ChatSlot) => (
          <>
            <h1 className="sr-only">{session.title}</h1>
            <ReconnectNotice />
            {children(chat)}
          </>
        )}
      </AppFrame>
      </StageProvider>
      <Toast toast={toast} />
    </CallGroupContext.Provider>
  );
}
