import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useChat } from "../../hooks/useChat";
import { useCommandShortcut } from "../../hooks/useCommandShortcut";
import { useFriends } from "../../hooks/useFriends";
import type { AuthUser, Channel, Group, Participant } from "../../lib/api";
import { isDirectChannel } from "../../lib/chat/direct";
import { canModerateMessage } from "../../lib/roles";
import { buildCommands } from "../../lib/commands";
import { STATUS_LABEL } from "../friends/StatusDot";
import ChatPanel from "../chat/ChatPanel";
import DirectChat from "../chat/DirectChat";
import FriendsPanel from "../friends/FriendsPanel";
import InviteDialog from "../invites/InviteDialog";
import AddGroupDialog from "../lobby/AddGroupDialog";
import QuickRoomDialog from "../lobby/QuickRoomDialog";
import type { SettingsTabId } from "../settings/settingsTabs";
import CommandPalette from "./CommandPalette";
import MembersPanel from "./MembersPanel";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";

/** O chat aberto, para a área principal decidir onde colocá-lo. */
export interface ChatSlot {
  /** O painel pronto (null = nenhum chat aberto). */
  panel: ReactNode | null;
  layout: "side" | "full";
}

/** O que o dock e a área principal podem pedir ao quadro (abrir a busca, a tripulação, etc.). */
export interface FrameActions {
  openPalette: () => void;
  toggleMembers: () => void;
  /** Abre ou fecha a lista de amigos. */
  toggleFriends: () => void;
  openQuickRoom: () => void;
  openAddGroup: () => void;
}

interface AppFrameProps {
  user: AuthUser;
  /** null enquanto carrega. */
  groups: Group[] | null;
  /** Constelação vista agora. */
  viewed: Group | null;
  currentRoom?: string;
  quickRoom?: { name: string; participants: Participant[] };
  /** Uma entrada em sala está em andamento: desativa os botões de entrar. */
  busy: boolean;
  onView: (groupId: string) => void;
  refresh: () => Promise<void>;
  /** Entra num grupo com um convite. Lança erro se o convite não valer. */
  acceptInvite: (code: string) => Promise<void>;
  onJoinChannel: (channel: Channel) => void;
  onJoinQuickRoom: (room: string) => void;
  onOpenSettings: (tab?: SettingsTabId) => void;
  /** Só no lobby: habilita "Sair da conta" na paleta. */
  onLogout?: () => void;
  /** O dock flutuante de baixo (do lobby ou da chamada). */
  dock: (actions: FrameActions) => ReactNode;
  /** Como o chat aberto aparece: ao lado da chamada ou ocupando a área principal. Padrão: ocupando. */
  chatLayout?: "side" | "full";
  /** Texto do botão que fecha o chat. */
  chatCloseLabel?: string;
  /** A área principal (a tela de boas-vindas ou a chamada). */
  children: ReactNode | ((actions: FrameActions, chat: ChatSlot) => ReactNode);
}

/**
 * O quadro do app, igual no lobby e na chamada. No computador: a barra lateral à esquerda (constelações, salas de voz,
 * canais de texto), a área principal ao lado e o dock embaixo dela. No celular: o horizonte no alto (TopBar), a área
 * principal e o dock embaixo. Também guarda as janelas que a navegação abre.
 */
export default function AppFrame(props: AppFrameProps) {
  const { user, groups, viewed, onOpenSettings } = props;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const friends = useFriends();
  const [addingGroup, setAddingGroup] = useState(false);
  const [invitingTo, setInvitingTo] = useState<Group | null>(null);
  const [quickRoomOpen, setQuickRoomOpen] = useState(false);

  const togglePalette = useCallback(() => setPaletteOpen((open) => !open), []);
  useCommandShortcut(togglePalette);

  const actions: FrameActions = {
    openPalette: () => setPaletteOpen(true),
    toggleMembers: () => {
      setFriendsOpen(false);
      setMembersOpen((open) => !open);
    },
    toggleFriends: () => {
      if (!friends.enabled) return;
      setMembersOpen(false);
      setFriendsOpen((open) => !open);
    },
    openQuickRoom: () => setQuickRoomOpen(true),
    openAddGroup: () => setAddingGroup(true),
  };

  const { openChannelId, openChat, closeChat } = useChat();
  const chatLayout = props.chatLayout ?? "full";

  // O canal do chat aberto, com o grupo dele. Se o canal sumiu (apagado, ou saí do grupo), o chat fecha.
  const chatChannel = useMemo(() => {
    if (!openChannelId || !groups || isDirectChannel(openChannelId)) return null;
    for (const group of groups) {
      const channel = group.channels.find((c) => c.id === openChannelId);
      if (channel) return { group, channel };
    }
    return null;
  }, [openChannelId, groups]);
  // Conversa direta: o amigo vem da lista de amigos. Se deixou de ser amigo (removido ou bloqueado), o chat fecha.
  const directId = openChannelId !== null && isDirectChannel(openChannelId) ? openChannelId : null;
  const directFriend = directId ? friends.friendOfChannel(directId) : null;
  const chatGone =
    openChannelId !== null &&
    (directId ? friends.overview !== null && directFriend === null : groups !== null && chatChannel === null);
  useEffect(() => {
    if (chatGone) closeChat();
  }, [chatGone, closeChat]);

  const chat: ChatSlot = {
    layout: chatLayout,
    panel: directFriend ? (
      <DirectChat
        key={directFriend.dm.channelId}
        friend={directFriend}
        selfId={user.id}
        onClose={closeChat}
        closeLabel={props.chatCloseLabel ?? "Fechar chat"}
        layout={chatLayout}
      />
    ) : chatChannel ? (
      <ChatPanel
        key={chatChannel.channel.id}
        channelId={chatChannel.channel.id}
        channelName={chatChannel.channel.name}
        groupName={chatChannel.group.name}
        canModerate={(authorId) => canModerateMessage(chatChannel.group, user.id, authorId)}
        selfId={user.id}
        onClose={closeChat}
        closeLabel={props.chatCloseLabel ?? "Fechar chat"}
        layout={chatLayout}
      />
    ) : null,
  };

  const { onView, onJoinChannel, onLogout, currentRoom } = props;
  const commands = useMemo(
    () =>
      buildCommands({
        groups: groups ?? [],
        viewed,
        currentRoom,
        joinChannel: onJoinChannel,
        openChat: (channel) => openChat(channel.id),
        viewGroup: onView,
        openSettings: onOpenSettings,
        openAddGroup: () => setAddingGroup(true),
        openQuickRoom: () => setQuickRoomOpen(true),
        inviteTo: setInvitingTo,
        toggleMembers: () => {
          setFriendsOpen(false);
          setMembersOpen((open) => !open);
        },
        openFriends: friends.enabled
          ? () => {
              setMembersOpen(false);
              setFriendsOpen(true);
            }
          : undefined,
        friends: (friends.overview?.friends ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          subtitle: `Mensagem direta · ${STATUS_LABEL[f.status]}${f.dm.unread > 0 ? ` · ${f.dm.unread} não lidas` : ""}`,
          open: () => openChat(f.dm.channelId),
        })),
        logout: onLogout,
      }),
    [groups, viewed, currentRoom, onJoinChannel, openChat, onView, onOpenSettings, onLogout, friends.enabled, friends.overview]
  );

  return (
    <div className="relative flex h-full overflow-hidden">
      <Sidebar
        user={user}
        groups={groups}
        viewed={viewed}
        currentRoom={currentRoom}
        quickRoom={props.quickRoom}
        busy={props.busy}
        onView={onView}
        onAddGroup={actions.openAddGroup}
        onQuickRoom={actions.openQuickRoom}
        onInvite={setInvitingTo}
        onChanged={props.refresh}
        onJoinChannel={onJoinChannel}
        onOpenPalette={actions.openPalette}
        onToggleMembers={actions.toggleMembers}
        onToggleFriends={actions.toggleFriends}
        onOpenSettings={onOpenSettings}
        onLogout={onLogout}
      />

      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
        <TopBar
          user={user}
          groups={groups}
          viewed={viewed}
          currentRoom={currentRoom}
          quickRoom={props.quickRoom}
          busy={props.busy}
          onView={onView}
          onAddGroup={actions.openAddGroup}
          onQuickRoom={actions.openQuickRoom}
          onInvite={setInvitingTo}
          onChanged={props.refresh}
          onJoinChannel={onJoinChannel}
          onOpenPalette={actions.openPalette}
          onToggleMembers={actions.toggleMembers}
        />

        <div className="flex min-h-0 flex-1 flex-col px-2 pt-2 md:px-3 md:pt-3">
          {typeof props.children === "function" ? props.children(actions, chat) : props.children}
        </div>

        {props.dock(actions)}
      </div>

      {membersOpen && <MembersPanel group={viewed} onClose={() => setMembersOpen(false)} onChanged={props.refresh} />}

      {friendsOpen && friends.enabled && (
        <FriendsPanel
          groups={groups}
          busy={props.busy}
          onClose={() => setFriendsOpen(false)}
          onOpenDirect={(friend) => {
            openChat(friend.dm.channelId);
            setFriendsOpen(false);
          }}
          onJoinChannel={(channel) => {
            setFriendsOpen(false);
            onJoinChannel(channel);
          }}
        />
      )}

      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}

      {addingGroup && (
        <AddGroupDialog
          canCreate={user.kind === "user"}
          onClose={() => setAddingGroup(false)}
          onCreated={async (groupId) => {
            onView(groupId);
            await props.refresh();
          }}
          onJoinCode={props.acceptInvite}
        />
      )}

      {invitingTo && <InviteDialog group={invitingTo} onClose={() => setInvitingTo(null)} />}

      {quickRoomOpen && (
        <QuickRoomDialog
          disabled={props.busy}
          onClose={() => setQuickRoomOpen(false)}
          onJoin={props.onJoinQuickRoom}
        />
      )}
    </div>
  );
}
