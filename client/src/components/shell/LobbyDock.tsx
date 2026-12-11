import type { AuthUser } from "../../lib/api";
import { useFriends } from "../../hooks/useFriends";
import { BoltIcon, GearIcon, LeaveIcon, SearchIcon, UserPlusIcon, UsersIcon } from "../icons";
import type { SettingsTabId } from "../settings/settingsTabs";
import { DockButton, DockDivider, DockIdentity, DockShell } from "./Dock";
import type { FrameActions } from "./AppFrame";

interface LobbyDockProps {
  user: AuthUser;
  actions: FrameActions;
  onOpenSettings: (tab?: SettingsTabId) => void;
  onLogout: () => void;
}

/** O dock fora da chamada: perfil, atalhos e Sair. Só no celular: no computador, a barra lateral faz esse papel. */
export default function LobbyDock({ user, actions, onOpenSettings, onLogout }: LobbyDockProps) {
  const isGuest = user.kind === "guest";
  const friends = useFriends();
  return (
    <DockShell label="Controles" className="md:hidden">
      <DockIdentity user={user} onClick={() => onOpenSettings("profile")} />
      <DockDivider />
      <DockButton label="Buscar e comandos" shortcut="Ctrl K" tone="ghost" onClick={actions.openPalette}>
        <SearchIcon />
      </DockButton>
      <DockButton label="Ver tripulação" tone="ghost" onClick={actions.toggleMembers}>
        <UsersIcon />
      </DockButton>
      {friends.enabled && (
        <DockButton label="Amigos" tone="ghost" badge={friends.overview?.attention ?? 0} onClick={actions.toggleFriends}>
          <UserPlusIcon />
        </DockButton>
      )}
      <DockButton label="Sala rápida" tone="ghost" onClick={actions.openQuickRoom}>
        <BoltIcon />
      </DockButton>
      <DockButton label="Configurações" tone="ghost" onClick={() => onOpenSettings()}>
        <GearIcon />
      </DockButton>
      <DockDivider />
      <DockButton label={isGuest ? "Sair ou criar conta" : "Sair da conta"} tone="danger" onClick={onLogout}>
        <LeaveIcon />
      </DockButton>
    </DockShell>
  );
}
