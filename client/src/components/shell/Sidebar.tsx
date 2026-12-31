import { Fragment, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useChat, useUnread } from "../../hooks/useChat";
import { useAchievements } from "../../hooks/useAchievements";
import { useUnreadNotifications } from "../../hooks/useNotificationCenter";
import { useFriends } from "../../hooks/useFriends";
import { createChannel, type AuthUser, type Channel, type Group, type Participant } from "../../lib/api";
import { categorySections, textRowTitle, voiceChannels } from "../../lib/channels";
import { useCollapsedCategories } from "../../hooks/useCollapsedCategories";
import { can } from "../../lib/roles";
import { closesDrawer, DRAWER_CLASS } from "../../lib/shell/drawer";
import { formatSpan } from "../../lib/moderation";
import Avatar from "../Avatar";
import type { HomeView } from "../../lib/friends/home";
import HomeNav from "../friends/HomeNav";
import { PRESENCE_LABEL } from "../friends/StatusDot";
import StatusPicker from "../status/StatusPicker";
import CreateChannelDialog from "../groups/CreateChannelDialog";
import InlineCreateForm from "../groups/InlineCreateForm";
import { BellIcon, BoltIcon, GearIcon, HandRaiseIcon, HeadphonesIcon, HomeIcon, LeaveIcon, PlusIcon, SearchIcon, HourglassIcon, SpeakerIcon, StageIcon, ThreadIcon, UserPlusIcon, UsersIcon } from "../icons";
import { StarMark } from "../Logo";
import type { SettingsTabId } from "../settings/settingsTabs";
import CategoryHeader from "./CategoryHeader";
import ChannelGlyph from "./ChannelGlyph";
import { useChannelMenu } from "./ChannelContextMenu";
import { Faces } from "./ChannelStrip";
import ConstellationMenu from "./ConstellationMenu";
import ConstellationRail from "./ConstellationRail";

interface SidebarProps {
  user: AuthUser;
  groups: Group[] | null;
  viewed: Group | null;
  /** Sala (LiveKit) da chamada em que estou, para destacar o canal. Ausente no lobby. */
  currentRoom?: string;
  quickRoom?: { name: string; participants: Participant[] };
  busy: boolean;
  onView: (groupId: string) => void;
  onAddGroup: () => void;
  onQuickRoom: () => void;
  onInvite: (group: Group) => void;
  onEdit: (group: Group) => void;
  onManageMembers: (group: Group) => void;
  onChanged: () => Promise<void>;
  onJoinChannel: (channel: Channel) => void;
  onOpenPalette: () => void;
  onOpenNotifications: () => void;
  onToggleMembers: () => void;
  /** A lista lateral de membros está aberta (destaca o botão). */
  membersOpen: boolean;
  onToggleFriends: () => void;
  /** A tela de Amigos está aberta (null = fechada): a coluna principal mostra as mensagens diretas no lugar dos canais. */
  home: { view: HomeView; openChannelId: string | null; onView: (view: HomeView) => void; onOpenDirect: (channelId: string) => void; onLeave: () => void } | null;
  onOpenSettings: (tab?: SettingsTabId) => void;
  /** Só no lobby: mostra o botão de sair da conta. */
  onLogout?: () => void;
  /** No celular a barra vira uma gaveta que desliza da esquerda (no computador estes dois são ignorados). */
  drawerOpen?: boolean;
  onCloseDrawer?: () => void;
}

const railButton =
  "relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-300 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent";

function RailButton(props: { label: string; active?: boolean; badge?: number; onClick: () => void; children: ReactNode }) {
  const { label, active = false, badge = 0, onClick, children } = props;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={badge > 0 ? `${label} (${badge} ${badge === 1 ? "nova" : "novas"})` : label}
      aria-pressed={active}
      title={label}
      className={`${railButton} ${active ? "bg-surface-700 text-ink" : ""}`}
    >
      {children}
      {badge > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white"
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 mt-4 flex items-center justify-between px-2">
      <h2 className="text-xs font-semibold text-gray-400">{children}</h2>
      {action}
    </div>
  );
}

/** A dica do canal de voz: quem está nele; num palco, o tópico (e a descrição) vêm na frente. */
function voiceRowTitle(channel: Channel): string | undefined {
  const who = channel.participants.length > 0 ? channel.participants.map((p) => p.name).join(", ") : null;
  if (channel.type !== "stage") return who ?? undefined;
  const lines = [channel.stage?.topic ?? "Canal de palco", channel.stage?.description, who ? `No canal: ${who}` : null].filter((x): x is string => !!x);
  return lines.join("\n");
}

const rowBase =
  "flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

/** Um canal de texto da lista: abre ou fecha o chat dele, com o número de mensagens novas. */
function TextChannelRow({ group, channel, onMenu, collapsed = false }: { group: Group; channel: Channel; onMenu: (e: MouseEvent<HTMLElement>, channel: Channel) => void; collapsed?: boolean }) {
  const { openChannelId, openChat, closeChat } = useChat();
  const unread = useUnread(channel.id);
  const open = openChannelId === channel.id;
  const threads = channel.activeThreads ?? 0;
  // Categoria recolhida: só ficam à vista o chat aberto e os que têm mensagem nova.
  if (collapsed && !open && unread === 0) return null;
  return (
    <li>
      <button
        type="button"
        onClick={() => (open ? closeChat() : openChat(channel.id))}
        onContextMenu={(e) => onMenu(e, channel)}
        aria-haspopup="menu"
        aria-pressed={open}
        title={textRowTitle(group, channel)}
        aria-label={unread > 0 ? `Chat de ${channel.name} (${unread} ${unread === 1 ? "nova" : "novas"})` : channel.private ? `Chat de ${channel.name} (canal privado)` : `Chat de ${channel.name}`}
        className={`${rowBase} ${open ? "bg-surface-700 font-semibold text-ink" : unread > 0 ? "font-semibold text-ink hover:bg-surface-700/70" : "text-gray-300 hover:bg-surface-700/70 hover:text-ink"}`}
      >
        <ChannelGlyph channel={channel} chat />
        <span className="min-w-0 flex-1 truncate">{channel.name}</span>
        {(channel.slowmodeMs ?? 0) > 0 && (
          <span title={`Modo lento: ${formatSpan(channel.slowmodeMs ?? 0)} entre mensagens`} className="flex shrink-0 items-center gap-0.5 text-[11px] leading-none text-gray-400">
            <HourglassIcon className="h-3.5 w-3.5" />
            <span aria-hidden="true">{formatSpan(channel.slowmodeMs ?? 0)}</span>
            <span className="sr-only">Modo lento de {formatSpan(channel.slowmodeMs ?? 0)}</span>
          </span>
        )}
        {threads > 0 && (
          <span
            title={`${threads} ${threads === 1 ? "tópico ativo" : "tópicos ativos"}`}
            className="flex shrink-0 items-center gap-0.5 text-[11px] font-semibold leading-none text-accent"
          >
            <ThreadIcon className="h-3.5 w-3.5" />
            <span aria-hidden="true">{threads > 9 ? "9+" : threads}</span>
            <span className="sr-only">{threads === 1 ? "1 tópico ativo" : `${threads} tópicos ativos`}</span>
          </span>
        )}
        {unread > 0 && (
          <span aria-hidden="true" className="flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
    </li>
  );
}

/**
 * A barra lateral do computador (a partir de md): a constelação no alto, os atalhos e as constelações numa coluna de ícones,
 * as salas de voz e os canais de texto, e quem sou eu embaixo. No celular ela vira uma gaveta que desliza da esquerda (abre pelo botão da TopBar ou deslizando da borda), igual ao Discord mobile.
 */
export default function Sidebar(props: SidebarProps) {
  const { user, groups, viewed, currentRoom, quickRoom, busy } = props;
  const { openChannelId, closeChat } = useChat();
  const friends = useFriends();
  const { unseen: unseenAchievements } = useAchievements();
  const unreadNotifications = useUnreadNotifications();
  const [creating, setCreating] = useState(false);
  const [creatingText, setCreatingText] = useState(false);
  const channelMenu = useChannelMenu(viewed, props.onChanged);
  const collapsedIds = useCollapsedCategories();
  const canCreate = viewed !== null && can(viewed, "channels.create");
  const inCall = currentRoom !== undefined;
  const drawerOpen = props.drawerOpen ?? false;
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  return (
    <>
    {/* Fundo escuro da gaveta (só no celular): tocar nele fecha. */}
    <div
      aria-hidden="true"
      onClick={props.onCloseDrawer}
      className={`fixed inset-0 z-30 bg-black/60 transition-opacity duration-200 md:hidden ${drawerOpen ? "opacity-100" : "pointer-events-none opacity-0"}`}
    />
    <aside
      aria-label="Navegação"
      data-drawer={drawerOpen ? "open" : "closed"}
      onTouchStart={(e) => {
        const t = e.touches[0];
        touchStart.current = t ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        const t = e.changedTouches[0];
        touchStart.current = null;
        if (drawerOpen && start && t && closesDrawer(t.clientX - start.x, t.clientY - start.y)) props.onCloseDrawer?.();
      }}
      className={`fixed inset-y-0 left-0 z-40 flex ${DRAWER_CLASS} shrink-0 rounded-r-2xl bg-surface-800 panel transition-[transform,visibility] duration-200 ease-out ${
        drawerOpen ? "visible translate-x-0" : "invisible -translate-x-full"
      } md:visible md:relative md:inset-auto md:z-20 md:m-3 md:mr-0 md:w-[19.5rem] md:translate-x-0 md:rounded-2xl md:bg-surface-800/90 md:transition-none`}
    >
      {/* coluna de ícones */}
      <nav aria-label="Atalhos" className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-surface-600/50 py-3">
        <span className="mb-2 flex h-10 w-10 items-center justify-center" title="Sirius-call">
          <StarMark className="h-7 w-7" />
          <span className="sr-only">Sirius-call</span>
        </span>
        <RailButton
          label="Início"
          active={!props.home && openChannelId === null}
          onClick={() => {
            props.home?.onLeave();
            closeChat();
          }}
        >
          <HomeIcon className="h-5 w-5" />
        </RailButton>
        <RailButton label={props.membersOpen ? "Esconder lista de membros" : "Mostrar lista de membros"} active={props.membersOpen} onClick={props.onToggleMembers}>
          <UsersIcon className="h-5 w-5" />
        </RailButton>
        {friends.enabled && (
          <RailButton label="Amigos e mensagens diretas" active={props.home !== null} badge={friends.overview?.attention ?? 0} onClick={props.onToggleFriends}>
            <UserPlusIcon className="h-5 w-5" />
          </RailButton>
        )}
        <RailButton label="Sala rápida" onClick={props.onQuickRoom}>
          <BoltIcon className="h-5 w-5" />
        </RailButton>
        <RailButton label="Notificações" badge={unreadNotifications} onClick={props.onOpenNotifications}>
          <BellIcon className="h-5 w-5" />
        </RailButton>
        <RailButton label="Buscar e comandos (Ctrl K)" onClick={props.onOpenPalette}>
          <SearchIcon className="h-5 w-5" />
        </RailButton>

        {/* as constelações (as minhas e as dos amigos), um clique para trocar */}
        <span aria-hidden="true" className="my-1 h-px w-8 shrink-0 bg-surface-600/60" />
        <ConstellationRail
          groups={groups}
          viewed={viewed}
          orientation="vertical"
          onView={props.onView}
          onAddGroup={props.onAddGroup}
          menu={{ user, onInvite: props.onInvite, onEdit: props.onEdit, onManageMembers: props.onManageMembers, onChanged: props.onChanged }}
        />
        <span aria-hidden="true" className="my-1 h-px w-8 shrink-0 bg-surface-600/60" />

        {/* Fora da chamada não há dock: este botão abre o áudio, o vídeo e a transmissão para ajustar antes de entrar. Na chamada, é a engrenagem do dock. */}
        {!inCall && (
          <RailButton label="Áudio, vídeo e transmissão" onClick={() => props.onOpenSettings("audio-video")}>
            <HeadphonesIcon className="h-5 w-5" />
          </RailButton>
        )}
        <RailButton label="Configurações do app" badge={unseenAchievements.length} onClick={() => props.onOpenSettings()}>
          <GearIcon className="h-5 w-5" />
        </RailButton>
      </nav>

      {/* coluna principal: constelação, salas, canais e eu */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {props.home ? (
          <HomeNav
            view={props.home.view}
            openChannelId={props.home.openChannelId}
            onView={props.home.onView}
            onOpenDirect={props.home.onOpenDirect}
            onSearch={props.onOpenPalette}
          />
        ) : (
          <>
        <div className="shrink-0 border-b border-surface-600/50 px-3 py-3">
          <ConstellationMenu
            groups={groups}
            viewed={viewed}
            user={user}
            onView={props.onView}
            onAddGroup={props.onAddGroup}
            onQuickRoom={props.onQuickRoom}
            onInvite={props.onInvite}
            onEdit={props.onEdit}
            onManageMembers={props.onManageMembers}
            onChanged={props.onChanged}
            manageOnly
          />
          <p className="mt-1.5 truncate px-1 text-xs text-gray-400">
            {viewed ? (viewed.memberCount === 1 ? "1 tripulante" : `${viewed.memberCount} tripulantes`) : "Conecte-se. Converse. Explore."}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {!viewed && !quickRoom && (
            <p className="mt-4 px-2 text-sm text-gray-400">Escolha ou crie uma constelação para ver os canais.</p>
          )}

          {/* o Comandante abre a tela detalhada de membros por aqui (também está no menu da constelação) */}
          {viewed && can(viewed, "members.manage") && (
            <button
              type="button"
              onClick={() => props.onManageMembers(viewed)}
              className={`${rowBase} mt-3 text-gray-300 hover:bg-surface-700/70 hover:text-ink`}
            >
              <UsersIcon className="h-4 w-4 shrink-0 opacity-80" />
              <span className="min-w-0 flex-1 truncate">Membros</span>
            </button>
          )}

          {(viewed || quickRoom) && (
            <>
              <SectionTitle
                action={
                  canCreate ? (
                    <button
                      type="button"
                      onClick={() => setCreating((open) => !open)}
                      aria-label="Criar canal de voz"
                      aria-expanded={creating}
                      title="Criar canal de voz"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <PlusIcon className="h-4 w-4" />
                    </button>
                  ) : undefined
                }
              >
                Salas de Voz
              </SectionTitle>

              {creating && viewed && (
                <div className="mb-2 rounded-xl bg-surface-700 p-2">
                  <InlineCreateForm
                    autoFocus
                    label="Nome do novo canal"
                    placeholder="Novo canal"
                    buttonLabel="Criar"
                    onCreate={async (name) => {
                      await createChannel(viewed.id, name);
                      await props.onChanged();
                      setCreating(false);
                    }}
                  />
                </div>
              )}

              <ul className="space-y-0.5">
                {quickRoom && (
                  <li>
                    <span aria-current="true" className={`${rowBase} bg-surface-700 font-semibold text-ink`}>
                      <BoltIcon className="h-4 w-4 shrink-0 text-accent-hover" />
                      <span className="min-w-0 flex-1 truncate">{quickRoom.name}</span>
                      <span className="shrink-0 text-xs tabular-nums text-gray-300">{quickRoom.participants.length}</span>
                    </span>
                  </li>
                )}
                {(viewed ? categorySections(viewed, voiceChannels(viewed), can(viewed, "channels.edit")) : []).map((section) => {
                  const collapsed = section.category ? collapsedIds.has(section.category.id) : false;
                  // Recolhida: só fica à vista o canal em que estou.
                  const shown = collapsed ? section.channels.filter((c) => currentRoom !== undefined && c.room === currentRoom) : section.channels;
                  return (
                    <Fragment key={section.category?.id ?? "loose"}>
                      {section.category && viewed && (
                        <CategoryHeader
                          group={viewed}
                          category={section.category}
                          collapsed={collapsed}
                          hiddenCount={section.channels.length - shown.length}
                          canManage={can(viewed, "channels.edit")}
                          onChanged={props.onChanged}
                        />
                      )}
                      {shown.map((channel) => {
                  const current = currentRoom !== undefined && channel.room === currentRoom;
                  return (
                    <li key={channel.id}>
                      <button
                        type="button"
                        aria-disabled={busy || current ? true : undefined}
                        onClick={() => {
                          if (!busy && !current) props.onJoinChannel(channel);
                        }}
                        onContextMenu={(e) => channelMenu.open(e, channel)}
                        aria-haspopup="menu"
                        aria-current={current ? "true" : undefined}
                        aria-label={current ? `Você está em ${channel.name}` : `Entrar no canal ${channel.name}`}
                        title={voiceRowTitle(channel)}
                        className={`${rowBase} aria-disabled:cursor-default ${
                          current
                            ? "bg-surface-700 font-semibold text-ink"
                            : "text-gray-300 hover:bg-surface-700/70 hover:text-ink aria-disabled:cursor-wait aria-disabled:opacity-60"
                        }`}
                      >
                        {channel.type === "stage" ? (
                          <StageIcon className={`h-4 w-4 shrink-0 ${current ? "text-accent-hover" : "text-accent opacity-90"}`} />
                        ) : (
                          <SpeakerIcon className={`h-4 w-4 shrink-0 ${current ? "text-accent-hover" : "opacity-80"}`} />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{channel.name}</span>
                          {channel.type === "stage" && (channel.stage?.topic || channel.stage?.closed) && (
                            <span className="block truncate text-[11px] font-normal text-gray-400">
                              {channel.stage?.closed ? "Palco fechado" : channel.stage?.topic}
                            </span>
                          )}
                        </span>
                        {channel.type === "stage" && channel.stage?.canModerate && channel.stage.queue.length > 0 && (
                          <span title={`${channel.stage.queue.length} ${channel.stage.queue.length === 1 ? "mão levantada" : "mãos levantadas"}`} className="flex shrink-0 items-center gap-0.5 text-[11px] font-semibold leading-none text-accent">
                            <HandRaiseIcon className="h-3.5 w-3.5" />
                            <span aria-hidden="true">{channel.stage.queue.length > 9 ? "9+" : channel.stage.queue.length}</span>
                            <span className="sr-only">{channel.stage.queue.length === 1 ? "1 mão levantada" : `${channel.stage.queue.length} mãos levantadas`}</span>
                          </span>
                        )}
                        <Faces participants={channel.participants} />
                        {(channel.participants.length > 0 || channel.userLimit) && (
                          <span className="shrink-0 text-xs tabular-nums text-gray-300" title={channel.userLimit ? `Limite de ${channel.userLimit} pessoas` : undefined}>
                            {channel.userLimit ? `${channel.participants.length}/${channel.userLimit}` : channel.participants.length}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                      })}
                    </Fragment>
                  );
                })}
              </ul>

              {viewed && viewed.channels.length > 0 && (
                <>
                  <SectionTitle
                    action={
                      canCreate ? (
                        <button
                          type="button"
                          onClick={() => setCreatingText(true)}
                          aria-label="Criar canal de texto"
                          title="Criar canal de texto"
                          className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <PlusIcon className="h-4 w-4" />
                        </button>
                      ) : undefined
                    }
                  >
                    Canais de Texto
                  </SectionTitle>
                  <ul className="space-y-0.5">
                    {categorySections(viewed, viewed.channels, false).map((section) => {
                      const collapsed = section.category ? collapsedIds.has(section.category.id) : false;
                      return (
                        <Fragment key={section.category?.id ?? "loose"}>
                          {section.category && (
                            <CategoryHeader group={viewed} category={section.category} collapsed={collapsed} hiddenCount={0} canManage={false} onChanged={props.onChanged} />
                          )}
                          {section.channels.map((channel) => (
                            <TextChannelRow key={channel.id} group={viewed} channel={channel} onMenu={channelMenu.open} collapsed={collapsed} />
                          ))}
                        </Fragment>
                      );
                    })}
                  </ul>
                </>
              )}
              {creatingText && viewed && <CreateChannelDialog group={viewed} kind="text" onClose={() => setCreatingText(false)} onCreated={props.onChanged} />}
            </>
          )}
        </div>
          </>
        )}

        {/* quem sou eu */}
        <div className="flex shrink-0 items-center gap-1 border-t border-surface-600/50 p-2">
          <button
            type="button"
            onClick={() => props.onOpenSettings("profile")}
            title="Editar perfil e avatar"
            aria-label={`Editar perfil de ${user.displayName}`}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl p-1 text-left outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Avatar avatar={user.avatar} name={user.displayName} frame={user.frame} className="h-10 w-10 text-xs" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold leading-tight">{user.displayName}</span>
              <span className="block truncate text-xs leading-tight text-gray-400">
                {inCall ? "Em chamada" : user.kind === "guest" ? "Convidado" : PRESENCE_LABEL[friends.overview?.presence ?? "online"]}
              </span>
            </span>
          </button>
          <StatusPicker placement="up" align="right" />
          {props.onLogout && (
            <button
              type="button"
              onClick={props.onLogout}
              aria-label={user.kind === "guest" ? "Sair ou criar conta" : "Sair da conta"}
              title={user.kind === "guest" ? "Sair ou criar conta" : "Sair da conta"}
              className={`${railButton} h-9 w-9 hover:text-red-400`}
            >
              <LeaveIcon className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
      {channelMenu.element}
    </aside>
    </>
  );
}
