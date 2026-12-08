import type { AuthUser } from "../../lib/api";
import Avatar from "../Avatar";
import type { SettingsTabId } from "../settings/settingsTabs";
import { GearIcon, LeaveIcon } from "../icons";

interface UserFooterProps {
  user: AuthUser;
  /** Sem argumento abre as Configurações; com "profile" abre direto a aba Perfil. */
  onOpenSettings: (tab?: SettingsTabId) => void;
  /** Sem isso o botão Sair não aparece (dentro da chamada, quem sai é o botão de desligar). */
  onLogout?: () => void;
}

const iconButton =
  "flex h-8 w-8 items-center justify-center rounded text-gray-400 transition hover:bg-surface-700 hover:text-white focus-visible:ring-2 focus-visible:ring-white outline-none";

/** Rodapé fixo da barra lateral: quem sou eu, Configurações e (no lobby) Sair. */
export default function UserFooter({ user, onOpenSettings, onLogout }: UserFooterProps) {
  const isGuest = user.kind === "guest";

  return (
    <div className="flex items-center gap-2 bg-surface-900/60 px-2 py-2">
      {/* Clicar no seu perfil abre a aba Perfil, para trocar o avatar. */}
      <button
        type="button"
        onClick={() => onOpenSettings("profile")}
        title="Editar perfil e avatar"
        aria-label={`Editar perfil de ${user.displayName}`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-0.5 text-left outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-white"
      >
        <Avatar avatar={user.avatar} name={user.displayName} className="h-9 w-9 text-xs" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-tight">{user.displayName}</span>
          <span className="block truncate text-xs leading-tight text-gray-400">{isGuest ? "Convidado" : "Conta"}</span>
        </span>
      </button>

      <button type="button" onClick={() => onOpenSettings()} title="Configurações" aria-label="Configurações" className={iconButton}>
        <GearIcon className="h-5 w-5" />
      </button>
      {onLogout && (
        <button
          type="button"
          onClick={onLogout}
          title={isGuest ? "Sair ou criar conta" : "Sair da conta"}
          aria-label={isGuest ? "Sair ou criar conta" : "Sair da conta"}
          className={iconButton}
        >
          <LeaveIcon className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
