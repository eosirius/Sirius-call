import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useChat, useTotalUnread } from "../../hooks/useChat";
import { useCommandShortcut } from "../../hooks/useCommandShortcut";
import { useChannelSwitchShortcut } from "../../hooks/useChannelSwitchShortcut";
import { useToast } from "../../hooks/useToast";
import Toast from "../Toast";
import { useChannelSearchShortcut } from "../../hooks/useChannelSearchShortcut";
import { channelSearchPrefix } from "../../lib/search/inChannel";
import { useMarkAllReadShortcut } from "../../hooks/useMarkAllReadShortcut";
import { markAllReadNotice } from "../../lib/chat/markAllRead";
import { downloadTextFile, exportChatText, exportFileName, exportNotice } from "../../lib/chat/exportText";
import { chatOrder, neighborChannel, neighborUnreadChannel } from "../../lib/channels";
import { useFirstRun } from "../../hooks/useFirstRun";
import { useShortcutsHelpKey } from "../../hooks/useShortcutsHelpKey";
import { useFriends } from "../../hooks/useFriends";
import type { AuthUser, Channel, Group, Participant } from "../../lib/api";
import { directChannelId, isDirectChannel } from "../../lib/chat/direct";
import { threadKey } from "../../lib/chat/threads";
import { useMutedGroups } from "../../hooks/useMutedGroups";
import { can, canModerateMessage } from "../../lib/roles";
import { buildCommands, statusNotice } from "../../lib/commands";
import type { HomeView } from "../../lib/friends/home";
import { STATUS_LABEL } from "../friends/StatusDot";
import ChatPanel from "../chat/ChatPanel";

// O painel de tópico só carrega quando alguém abre um (a maioria das sessões nunca abre).
const ThreadPanel = lazy(() => import("../chat/ThreadPanel"));
const WelcomeScreen = lazy(() => import("../groups/WelcomeScreen"));
const ShortcutsHelp = lazy(() => import("../help/ShortcutsHelp"));
const NotificationCenter = lazy(() => import("../notifications/NotificationCenter"));
import DirectChat, { type DirectPeer } from "../chat/DirectChat";
import FriendsHome from "../friends/FriendsHome";
import EditGroupDialog from "../groups/EditGroupDialog";
import InviteDialog from "../invites/InviteDialog";
import MemberSidebar from "../members/MemberSidebar";
import MembersManager from "../members/MembersManager";
import AddGroupDialog from "../lobby/AddGroupDialog";
import QuickRoomDialog from "../lobby/QuickRoomDialog";
import type { SettingsTabId } from "../settings/settingsTabs";
import Presence from "../Presence";
import { JOIN_CHANNEL_EVENT, type JoinChannelRequest } from "../../lib/call/pings";
import CommandPalette, { type SearchHandlers } from "./CommandPalette";
import MembersPanel from "./MembersPanel";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { opensDrawer } from "../../lib/shell/drawer";
import { clearLeaving, takeRoomSwitch } from "../../lib/motion/ui";

const MEMBERS_OPEN_KEY = "discord-lite:members-open";

/** A lista lateral de membros lembra se estava aberta. Na primeira vez, abre só em telas largas (para não apertar a chamada). */
function loadMembersOpen(): boolean {
  try {
    const saved = window.localStorage.getItem(MEMBERS_OPEN_KEY);
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch {
    // Sem armazenamento (modo privado): vale o padrão.
  }
  return window.innerWidth >= 1280;
}

function saveMembersOpen(open: boolean): void {
  try {
    window.localStorage.setItem(MEMBERS_OPEN_KEY, open ? "1" : "0");
  } catch {
    // Só uma comodidade: se não der para guardar, tudo continua funcionando.
  }
}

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
  /** Abre ou fecha a tela de Amigos (a página inicial de amigos e mensagens diretas). */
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
  /** O chat de canal fica fixo na área principal (sem botão de fechar). Conversas diretas continuam fecháveis. */
  chatPinned?: boolean;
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
  const { user, groups, viewed, onOpenSettings, onView, onJoinChannel } = props;
  // Dentro da chamada o quadro NUNCA entra com fade: o fade começa invisível e, se a tela demora a pintar (a sala conecta
  // enquanto isso), a janela inteira ficava preta por segundos. Só o lobby (sem sala) entra com fade.
  const [fadeIn] = useState(() => {
    const switched = takeRoomSwitch();
    return !switched && !props.currentRoom;
  });
  // Qualquer quadro que nasce limpa um esmaecimento de saída que tenha sobrado (rede de segurança além do tempo limite).
  useEffect(() => clearLeaving(), []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // A lista lateral de membros (fixa no computador). O painel de tripulação com abas (em chamada, banidos, registro) abre por cima dela.
  const [membersOpen, setMembersOpen] = useState(loadMembersOpen);
  const [crewOpen, setCrewOpen] = useState(false);
  // A tela detalhada de membros e a edição de nome/foto (só o Comandante).
  const [managing, setManaging] = useState(false);
  const [editing, setEditing] = useState<Group | null>(null);
  // A tela de Amigos (como a página inicial do Discord): ocupa a área principal; a barra lateral troca os canais pelas mensagens diretas.
  const [homeOpen, setHomeOpen] = useState(false);
  const [homeView, setHomeView] = useState<HomeView>("friends");
  const friends = useFriends();
  const [addingGroup, setAddingGroup] = useState(false);
  const [invitingTo, setInvitingTo] = useState<Group | null>(null);
  const [quickRoomOpen, setQuickRoomOpen] = useState(false);
  // Acolhimento: constelações cuja tela de boas-vindas a pessoa fechou com "Agora não" (volta na próxima vez que o app abrir).
  const [welcomeDismissed, setWelcomeDismissed] = useState<string[]>([]);
  const firstRun = useFirstRun();
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  // No celular a barra lateral é uma gaveta (constelações, salas de voz e canais de texto, como no Discord mobile).
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerTouch = useRef<{ x: number; y: number } | null>(null);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  useShortcutsHelpKey(useCallback(() => setShortcutsOpen(true), []));

  // O que a busca já traz escrito: vazio no Ctrl+K, `em:canal ` no Ctrl+Shift+F.
  const [paletteQuery, setPaletteQuery] = useState("");
  const togglePalette = useCallback(() => {
    setPaletteQuery("");
    setPaletteOpen((open) => !open);
  }, []);
  useCommandShortcut(togglePalette);

  const toggleMembers = useCallback(() => {
    setHomeOpen(false);
    setMembersOpen((open) => {
      saveMembersOpen(!open);
      return !open;
    });
  }, []);

  // Trocar de constelação fecha a gestão de membros (ela é da constelação em que foi aberta).
  const viewedId = viewed?.id ?? null;
  useEffect(() => {
    setManaging(false);
    setCrewOpen(false);
  }, [viewedId]);
  // Se o cargo muda (ou a constelação some), a tela de gestão não fica aberta sem a permissão.
  const managingAllowed = viewed !== null && can(viewed, "members.manage");
  useEffect(() => {
    if (!managingAllowed) setManaging(false);
  }, [managingAllowed]);

  // O app desktop (Tauri) pede "Nova chamada" pelo menu da bandeja: abre a janela de sala rápida.
  useEffect(() => {
    const open = () => setQuickRoomOpen(true);
    window.addEventListener("sirius:new-call", open);
    return () => window.removeEventListener("sirius:new-call", open);
  }, []);

  // O aviso de conquista pede "Ver na Coleção" por evento (ele fica acima do quadro do app).
  useEffect(() => {
    const open = (e: Event) => {
      const tab = (e as CustomEvent<unknown>).detail;
      if (tab === "collection") onOpenSettings("collection");
    };
    window.addEventListener("sirius:open-settings", open);
    return () => window.removeEventListener("sirius:open-settings", open);
  }, [onOpenSettings]);

  const actions: FrameActions = {
    openPalette: () => setPaletteOpen(true),
    toggleMembers,
    toggleFriends: () => {
      if (!friends.enabled) return;
      setHomeView("friends");
      setHomeOpen((open) => !open);
    },
    openQuickRoom: () => setQuickRoomOpen(true),
    openAddGroup: () => setAddingGroup(true),
  };

  const { openChannelId, openChat, closeChat, send: sendChat, store: chatStore } = useChat();
  // Constelações silenciadas neste aparelho: os canais delas não contam mensagens não lidas.
  const mutedGroups = useMutedGroups();
  useEffect(() => {
    const ids = new Set<string>();
    // Constelação silenciada = todos os canais dela; canal silenciado = só ele (a mesma lista guarda os dois tipos de id).
    for (const group of groups ?? []) {
      const all = group.id in mutedGroups;
      for (const channel of group.channels) if (all || channel.id in mutedGroups) ids.add(channel.id);
    }
    chatStore.setMuted(ids);
  }, [groups, mutedGroups, chatStore]);
  const chatLayout = props.chatLayout ?? "full";
  // O tópico aberto no painel lateral do chat (id da mensagem de origem). Vale só para o canal em que foi aberto.
  const [openThread, setOpenThread] = useState<{ channelId: string; id: number } | null>(null);
  useEffect(() => {
    setOpenThread((current) => (current && current.channelId !== openChannelId ? null : current));
  }, [openChannelId]);

  // O canal do chat aberto, com o grupo dele. Se o canal sumiu (apagado, ou saí do grupo), o chat fecha.
  const chatChannel = useMemo(() => {
    if (!openChannelId || !groups || isDirectChannel(openChannelId)) return null;
    for (const group of groups) {
      const channel = group.channels.find((c) => c.id === openChannelId);
      if (channel) return { group, channel };
    }
    return null;
  }, [openChannelId, groups]);
  // Alt+↑ / Alt+↓: canal anterior ou próximo, na ordem da lista "Canais de Texto" da constelação do chat aberto (ou da vista).
  // Com Shift, só os que têm mensagens não lidas.
  const { toast: readToast, show: showReadToast } = useToast(3500);
  const markAllRead = useCallback(() => showReadToast(markAllReadNotice(chatStore.markAllRead()), "info"), [chatStore, showReadToast]);
  useMarkAllReadShortcut(markAllRead);
  // "Baixar a conversa deste canal": só do chat de canal aberto (conversa direta fica de fora).
  const exportChat = useMemo(() => {
    if (!chatChannel) return undefined;
    const { group, channel } = chatChannel;
    return {
      label: `#${channel.name}`,
      run: () => {
        const { messages } = chatStore.getChannel(channel.id);
        if (messages.length === 0) {
          showReadToast(exportNotice(0), "info");
          return;
        }
        const now = Date.now();
        downloadTextFile(exportChatText({ channelName: channel.name, groupName: group.name, messages, now }), exportFileName(channel.name, now));
        showReadToast(exportNotice(messages.length), "info");
      },
    };
  }, [chatChannel, chatStore, showReadToast]);
  // Ctrl+Shift+F: busca só no canal que está aberto (conversa direta ou sem canal: busca comum).
  const searchHere = useCallback(() => {
    const channel = (groups ?? []).flatMap((g) => g.channels).find((c) => c.id === openChannelId);
    setPaletteQuery(channelSearchPrefix(channel?.name));
    setPaletteOpen(true);
  }, [groups, openChannelId]);
  useChannelSearchShortcut(searchHere);
  useChannelSwitchShortcut(({ direction, unreadOnly }) => {
    const order = chatOrder(chatChannel?.group ?? viewed);
    const current = chatChannel?.channel.id ?? null;
    const target = unreadOnly ? neighborUnreadChannel(order, current, direction, (id) => chatStore.getUnread(id)) : neighborChannel(order, current, direction);
    if (target) openChat(target.id);
  });
  // Conversa direta: o amigo vem da lista de amigos. Se deixou de ser amigo (removido ou bloqueado), o chat fecha.
  const directId = openChannelId !== null && isDirectChannel(openChannelId) ? openChannelId : null;
  const directFriend = directId ? friends.friendOfChannel(directId) : null;
  // Quem não é amigo: a solicitação que recebi, a conversa aceita ou a que eu mandei (vêm da lista de amigos), ou alguém
  // que acabei de procurar pelo cartão de um membro e ainda não escrevi (`strangers`).
  const [strangers, setStrangers] = useState<Record<string, { id: string; name: string }>>({});
  const directPeer = useMemo<DirectPeer | null>(() => {
    if (!directId) return null;
    if (directFriend) return { id: directFriend.id, name: directFriend.name, channelId: directId, relation: "friend" };
    const received = friends.overview?.messageRequests.find((r) => r.channelId === directId);
    if (received) return { id: received.id, name: received.name, channelId: directId, relation: "received" };
    const talk = friends.overview?.conversations.find((c) => c.channelId === directId);
    if (talk) return { id: talk.id, name: talk.name, channelId: directId, relation: talk.state === "sent" ? "sent" : "accepted" };
    const stub = strangers[directId];
    return stub ? { id: stub.id, name: stub.name, channelId: directId, relation: "new" } : null;
  }, [directId, directFriend, friends.overview, strangers]);
  const chatGone =
    openChannelId !== null &&
    (directId ? friends.overview !== null && directPeer === null : groups !== null && chatChannel === null);
  useEffect(() => {
    if (chatGone) closeChat();
  }, [chatGone, closeChat]);

  /**
   * Mensagem rápida a um membro (botão ou cartão ao passar o mouse). Com `text`, manda a mensagem primeiro: entre amigos
   * é uma mensagem direta; entre quem não é amigo vira uma solicitação de mensagem (o servidor confere o grupo em comum).
   * Se o envio falhar, o erro volta para quem chamou e a conversa não abre.
   */
  const messageMember = useCallback(
    async (person: { id: string; name: string }, text?: string) => {
      if (!friends.enabled || person.id === user.id) return;
      const channelId = directChannelId(user.id, person.id);
      setStrangers((current) => (current[channelId] ? current : { ...current, [channelId]: person }));
      if (text) await sendChat(channelId, text);
      openChat(channelId);
    },
    [friends.enabled, user.id, sendChat, openChat]
  );

  const showHome = homeOpen && friends.enabled;
  /** Sair da tela de Amigos (voltar para a constelação e o chat de antes). */
  const leaveHome = useCallback(() => setHomeOpen(false), []);
  const viewGroup = useCallback(
    (groupId: string) => {
      setHomeOpen(false);
      onView(groupId);
    },
    [onView]
  );

  // "Entrar" no convite "fulano te chamou para #canal" (components/call/CallPingAlerts): vai para a constelação e entra no canal.
  useEffect(() => {
    const onJoin = (event: Event) => {
      const request = (event as CustomEvent<JoinChannelRequest>).detail;
      const group = groups?.find((g) => g.id === request?.groupId);
      const channel = group?.channels.find((c) => c.id === request.channelId);
      if (!group || !channel || channel.room === props.currentRoom) return;
      viewGroup(group.id);
      onJoinChannel(channel);
    };
    window.addEventListener(JOIN_CHANNEL_EVENT, onJoin);
    return () => window.removeEventListener(JOIN_CHANNEL_EVENT, onJoin);
  }, [groups, viewGroup, onJoinChannel, props.currentRoom]);

  // O canal de voz em que estou agora, se é da constelação vista: dele saem os convites "Chamar para #canal".
  const callChannel = props.currentRoom !== undefined && viewed ? (viewed.channels.find((c) => c.room === props.currentRoom) ?? null) : null;
  const openHomeView = useCallback(
    (view: HomeView) => {
      setHomeView(view);
      // Voltar para a lista (ou as solicitações) fecha a conversa direta aberta.
      if (directId !== null) closeChat();
    },
    [directId, closeChat]
  );

  // Botões do tutorial de primeiro uso: abrem a janela de cada passo.
  const { pendingAction, consumeAction } = firstRun;
  const friendsOn = friends.enabled;
  useEffect(() => {
    if (!pendingAction) return;
    if (pendingAction === "add-group") setAddingGroup(true);
    else if (pendingAction === "quick-room") setQuickRoomOpen(true);
    else if (pendingAction === "friends") {
      if (friendsOn) setHomeOpen(true);
    } else onOpenSettings("profile");
    consumeAction();
  }, [pendingAction, consumeAction, friendsOn, onOpenSettings]);

  // Acolhimento pendente: abre a tela de boas-vindas da primeira constelação que espera resposta (nunca por cima do tutorial nem numa chamada).
  const welcomeGroup = !firstRun.visible && props.currentRoom === undefined ? (groups ?? []).find((g) => g.welcomePending === true && !welcomeDismissed.includes(g.id)) : undefined;

  const chat: ChatSlot = {
    layout: showHome ? "full" : chatLayout,
    panel: directPeer && (showHome || !homeOpen) ? (
      <DirectChat
        key={directPeer.channelId}
        peer={directPeer}
        selfId={user.id}
        onClose={closeChat}
        closeLabel={showHome ? "Voltar aos amigos" : (props.chatCloseLabel ?? "Fechar chat")}
        layout={showHome ? "full" : chatLayout}
      />
    ) : showHome ? (
      <FriendsHome
        view={homeView}
        onView={openHomeView}
        groups={groups}
        busy={props.busy}
        onOpenDirect={openChat}
        onJoinChannel={onJoinChannel}
      />
    ) : chatChannel ? (
      <ChatPanel
        key={chatChannel.channel.id}
        channelId={chatChannel.channel.id}
        channelName={chatChannel.channel.name}
        groupName={chatChannel.group.name}
        canModerate={(authorId) => canModerateMessage(chatChannel.group, user.id, authorId)}
        canPin={can(chatChannel.group, "messages.moderate")}
        groupId={chatChannel.group.id}
        group={chatChannel.group}
        selfId={user.id}
        onClose={props.chatPinned ? undefined : closeChat}
        closeLabel={props.chatCloseLabel ?? "Fechar chat"}
        layout={chatLayout}
        onOpenThread={(id) => setOpenThread({ channelId: chatChannel.channel.id, id })}
        overlay={
          openThread && openThread.channelId === chatChannel.channel.id ? (
            <Suspense fallback={null}>
              <ThreadPanel
                key={openThread.id}
                channelId={chatChannel.channel.id}
                channelName={chatChannel.channel.name}
                threadId={openThread.id}
                groupName={chatChannel.group.name}
                group={chatChannel.group}
                selfId={user.id}
                canPin={can(chatChannel.group, "messages.moderate")}
                canModerate={(authorId) => canModerateMessage(chatChannel.group, user.id, authorId)}
                onClose={() => setOpenThread(null)}
                onShowOrigin={() => {
                  setOpenThread(null);
                  chatStore.requestJump(chatChannel.channel.id, openThread.id);
                }}
              />
            </Suspense>
          ) : null
        }
      />
    ) : null,
  };

  const { onLogout, currentRoom } = props;
  const commands = useMemo(
    () =>
      buildCommands({
        groups: groups ?? [],
        viewed,
        currentRoom,
        joinChannel: onJoinChannel,
        openChat: (channel) => openChat(channel.id),
        viewGroup,
        openSettings: onOpenSettings,
        openAddGroup: () => setAddingGroup(true),
        openQuickRoom: () => setQuickRoomOpen(true),
        openShortcuts: () => setShortcutsOpen(true),
        openNotifications: () => setNotificationsOpen(true),
        inviteTo: setInvitingTo,
        toggleMembers,
        editGroup: setEditing,
        manageMembers: () => setManaging(true),
        openFriends: friends.enabled
          ? () => {
              setHomeView("friends");
              setHomeOpen(true);
            }
          : undefined,
        friends: (friends.overview?.friends ?? []).map((f) => ({
          id: f.id,
          name: f.name,
          subtitle: `Mensagem direta · ${STATUS_LABEL[f.status]}${f.dm.unread > 0 ? ` · ${f.dm.unread} não lidas` : ""}`,
          open: () => openChat(f.dm.channelId),
        })),
        markAllRead,
        exportChat,
        setStatus: friends.enabled
          ? (presence, minutes) => {
              friends
                .setPresence(presence, minutes)
                .then(() => showReadToast(statusNotice(presence, minutes), "info"))
                .catch(() => showReadToast("Não foi possível trocar o status.", "error"));
            }
          : undefined,
        isAccount: friends.enabled,
        logout: onLogout,
      }),
    [groups, viewed, currentRoom, onJoinChannel, openChat, viewGroup, onOpenSettings, onLogout, friends.enabled, friends.overview, toggleMembers, markAllRead, exportChat, showReadToast]
  );

  // O que fazer com cada resultado da busca (Ctrl+K). A busca é do servidor, que só procura onde a pessoa já pode ler.
  const searchHandlers = useMemo<SearchHandlers>(
    () => ({
      openMessage: (hit) => {
        if (hit.groupId) viewGroup(hit.groupId);
        else setHomeOpen(false);
        openChat(hit.channelId);
        if (hit.threadId) {
          // Resposta de tópico: abre o painel do tópico e rola até ela lá dentro.
          setOpenThread({ channelId: hit.channelId, id: hit.threadId });
          chatStore.requestJump(threadKey(hit.channelId, hit.threadId), hit.id);
        } else {
          chatStore.requestJump(hit.channelId, hit.id);
        }
      },
      openThread: (hit) => {
        viewGroup(hit.groupId);
        openChat(hit.channelId);
        setOpenThread({ channelId: hit.channelId, id: hit.id });
      },
      openChannel: (hit) => {
        viewGroup(hit.groupId);
        openChat(hit.channelId);
      },
      openPerson: (hit) => {
        if (friends.enabled && !hit.id.startsWith("gst_")) void messageMember({ id: hit.id, name: hit.name });
        else if (hit.groupId) viewGroup(hit.groupId);
      },
      openRole: (hit) => viewGroup(hit.groupId),
    }),
    [viewGroup, openChat, chatStore, friends.enabled, messageMember]
  );

  // A gaveta fecha sozinha quando a pessoa escolhe algo nela (um chat, uma sala, uma tela de Amigos) e com Esc.
  useEffect(() => setDrawerOpen(false), [openChannelId, currentRoom, showHome, homeView]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);
  // Quem está esperando: mensagens novas dos canais e avisos de amigos (a bolinha do botão da gaveta).
  const attention = useTotalUnread() + (friends.overview?.attention ?? 0);
  // Ação da gaveta que abre outra coisa: a gaveta fecha antes.
  const thenClose = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
    setDrawerOpen(false);
    fn(...args);
  };

  return (
    <div
      className={`${fadeIn ? "ui-page " : ""}relative flex h-full overflow-hidden`}
      onTouchStart={(e) => {
        const t = e.touches[0];
        drawerTouch.current = t ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const start = drawerTouch.current;
        const t = e.changedTouches[0];
        drawerTouch.current = null;
        if (start && t && !drawerOpen && opensDrawer(start.x, t.clientX - start.x, t.clientY - start.y)) setDrawerOpen(true);
      }}
    >
      <Sidebar
        user={user}
        groups={groups}
        viewed={viewed}
        currentRoom={currentRoom}
        quickRoom={props.quickRoom}
        busy={props.busy}
        onView={viewGroup}
        onAddGroup={thenClose(actions.openAddGroup)}
        onQuickRoom={thenClose(actions.openQuickRoom)}
        onInvite={thenClose(setInvitingTo)}
        onEdit={thenClose(setEditing)}
        onManageMembers={thenClose(() => setManaging(true))}
        onChanged={props.refresh}
        onJoinChannel={thenClose(onJoinChannel)}
        onOpenPalette={thenClose(actions.openPalette)}
        onOpenNotifications={thenClose(() => setNotificationsOpen(true))}
        onToggleMembers={thenClose(actions.toggleMembers)}
        membersOpen={membersOpen}
        onToggleFriends={thenClose(actions.toggleFriends)}
        home={showHome ? { view: homeView, openChannelId: directId, onView: openHomeView, onOpenDirect: openChat, onLeave: thenClose(leaveHome) } : null}
        onOpenSettings={thenClose(onOpenSettings)}
        onLogout={onLogout}
        drawerOpen={drawerOpen}
        onCloseDrawer={closeDrawer}
      />

      <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col">
        <TopBar
          viewed={viewed}
          attention={attention}
          onOpenDrawer={() => setDrawerOpen(true)}
          onOpenPalette={actions.openPalette}
          onToggleMembers={actions.toggleMembers}
          membersOpen={membersOpen}
        />

        <div className="flex min-h-0 flex-1 flex-col px-2 pt-2 md:px-3 md:pt-3">
          {typeof props.children === "function" ? props.children(actions, chat) : props.children}
        </div>

        {props.dock(actions)}

        <Presence show={managing && viewed !== null && managingAllowed}>
          {viewed && <MembersManager key={viewed.id} group={viewed} onClose={() => setManaging(false)} onChanged={props.refresh} />}
        </Presence>
      </div>

      {/* appear={false}: o app abrindo com a lista já aberta não anima; só abrir e fechar depois */}
      <Presence show={membersOpen && viewed !== null && !showHome} appear={false}>
        {viewed && (
          <MemberSidebar
            key={viewed.id}
            group={viewed}
            onClose={toggleMembers}
            onOpenCrew={() => setCrewOpen(true)}
            onManage={() => setManaging(true)}
            onMessage={messageMember}
            callChannel={callChannel}
          />
        )}
      </Presence>

      <Presence show={crewOpen}>
        <MembersPanel group={viewed} besideMembers={membersOpen && viewed !== null && !showHome} onClose={() => setCrewOpen(false)} onChanged={props.refresh} />
      </Presence>

      {paletteOpen && <CommandPalette key={paletteQuery} initialQuery={paletteQuery} commands={commands} search={searchHandlers} onClose={() => setPaletteOpen(false)} />}

      {addingGroup && (
        <AddGroupDialog
          canCreate={user.kind === "user"}
          onClose={() => setAddingGroup(false)}
          onCreated={async (groupId) => {
            viewGroup(groupId);
            await props.refresh();
          }}
          onJoinCode={props.acceptInvite}
        />
      )}

      {invitingTo && <InviteDialog group={invitingTo} onClose={() => setInvitingTo(null)} />}

      {welcomeGroup && (
        <Suspense fallback={null}>
          <WelcomeScreen
            key={welcomeGroup.id}
            group={welcomeGroup}
            onClose={() => setWelcomeDismissed((list) => [...list, welcomeGroup.id])}
            onDone={async (channelId) => {
              setWelcomeDismissed((list) => [...list, welcomeGroup.id]);
              await props.refresh();
              viewGroup(welcomeGroup.id);
              if (channelId) openChat(channelId);
            }}
          />
        </Suspense>
      )}

      {notificationsOpen && (
        <Suspense fallback={null}>
          <NotificationCenter
            onClose={() => setNotificationsOpen(false)}
            onOpenChannel={(channelId, groupId) => {
              if (groupId && !isDirectChannel(channelId)) viewGroup(groupId);
              openChat(channelId);
            }}
            onOpenCollection={() => onOpenSettings("collection")}
            onOpenFriends={() => {
              if (!friends.enabled) return;
              setHomeView("friends");
              setHomeOpen(true);
            }}
          />
        </Suspense>
      )}

      <Toast toast={readToast} />

      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsHelp onClose={() => setShortcutsOpen(false)} />
        </Suspense>
      )}

      {editing && <EditGroupDialog group={editing} onClose={() => setEditing(null)} onSaved={props.refresh} />}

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
