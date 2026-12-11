import type { AuthUser } from "../../lib/api";
import { useFriends } from "../../hooks/useFriends";
import { BoltIcon, GearIcon, HeadphonesIcon, LeaveIcon, SearchIcon, UserPlusIcon, UsersIcon } from "../icons";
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
      {/* No celular, busca e tripulação já estão no topo: aqui ficam só os atalhos que não se repetem, e o Sair cabe na mesma linha. */}
      <DockButton label="Buscar e comandos" shortcut="Ctrl K" tone="ghost" hideOnPhone onClick={actions.openPalette}>
        <SearchIcon />
      </DockButton>
      <DockButton label="Ver tripulação" tone="ghost" hideOnPhone onClick={actions.toggleMembers}>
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
      {/* sem chamada não há dock de chamada: este botão abre áudio, vídeo e transmissão para ajustar antes de entrar */}
      <DockButton label="Áudio, vídeo e transmissão" tone="ghost" hideOnPhone onClick={() => onOpenSettings("audio-video")}>
        <HeadphonesIcon />
      </DockButton>
      <DockButton label="Configurações do app" tone="ghost" onClick={() => onOpenSettings()}>
        <GearIcon />
      </DockButton>
      <DockDivider />
      <DockButton label={isGuest ? "Sair ou criar conta" : "Sair da conta"} tone="danger" onClick={onLogout}>
        <LeaveIcon />
      </DockButton>
    </DockShell>
  );
}
