import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useCommandShortcut } from "../../hooks/useCommandShortcut";
import type { AuthUser, Channel, Group, Participant } from "../../lib/api";
import { buildCommands } from "../../lib/commands";
import InviteDialog from "../invites/InviteDialog";
import AddGroupDialog from "../lobby/AddGroupDialog";
import QuickRoomDialog from "../lobby/QuickRoomDialog";
import type { SettingsTabId } from "../settings/settingsTabs";
import CommandPalette from "./CommandPalette";
import MembersPanel from "./MembersPanel";
import TopBar from "./TopBar";

/** O que o dock e a área principal podem pedir ao quadro (abrir a busca, a tripulação, etc.). */
export interface FrameActions {
  openPalette: () => void;
  toggleMembers: () => void;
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
  /** A área principal (a tela de boas-vindas ou a chamada). */
  children: ReactNode | ((actions: FrameActions) => ReactNode);
}

/**
 * O quadro do app, igual no lobby e na chamada: o horizonte no alto (constelações e canais),
 * a área principal no meio e o dock flutuante embaixo. Também guarda as janelas que a navegação abre.
 */
export default function AppFrame(props: AppFrameProps) {
  const { user, groups, viewed, onOpenSettings } = props;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [addingGroup, setAddingGroup] = useState(false);
  const [invitingTo, setInvitingTo] = useState<Group | null>(null);
  const [quickRoomOpen, setQuickRoomOpen] = useState(false);

  const togglePalette = useCallback(() => setPaletteOpen((open) => !open), []);
  useCommandShortcut(togglePalette);

  const actions: FrameActions = {
    openPalette: () => setPaletteOpen(true),
    toggleMembers: () => setMembersOpen((open) => !open),
    openQuickRoom: () => setQuickRoomOpen(true),
    openAddGroup: () => setAddingGroup(true),
  };

  const { onView, onJoinChannel, onLogout, currentRoom } = props;
  const commands = useMemo(
    () =>
      buildCommands({
        groups: groups ?? [],
        viewed,
        currentRoom,
        joinChannel: onJoinChannel,
        viewGroup: onView,
        openSettings: onOpenSettings,
        openAddGroup: () => setAddingGroup(true),
        openQuickRoom: () => setQuickRoomOpen(true),
        inviteTo: setInvitingTo,
        toggleMembers: () => setMembersOpen((open) => !open),
        logout: onLogout,
      }),
    [groups, viewed, currentRoom, onJoinChannel, onView, onOpenSettings, onLogout]
  );

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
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
        {typeof props.children === "function" ? props.children(actions) : props.children}
      </div>

      {props.dock(actions)}

      {membersOpen && <MembersPanel group={viewed} onClose={() => setMembersOpen(false)} />}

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
