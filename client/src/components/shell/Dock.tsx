import type { ReactNode } from "react";
import type { AuthUser } from "../../lib/api";
import Avatar from "../Avatar";
import StatusPicker from "../status/StatusPicker";

/** A barra flutuante de baixo: uma pílula com os controles. Ocupa seu próprio espaço, então nada fica escondido atrás dela. */
export function DockShell({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    // No celular a barra ocupa a largura toda, numa linha só, com os botões bem distribuídos (nada cai sozinho na linha de baixo)
    // e respeitando a área segura do aparelho (barra de gestos). Daí em diante é a pílula centralizada de sempre.
    <div className={`pointer-events-none flex shrink-0 justify-center px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 sm:pb-3 sm:pt-2 md:pb-4 ${className}`}>
      <div
        role="toolbar"
        aria-label={label}
        className="pointer-events-auto flex w-full max-w-full items-center justify-between gap-1 rounded-[2rem] bg-surface-800/90 px-2.5 py-1.5 panel dock-glow sm:w-auto sm:flex-wrap sm:justify-center sm:gap-2 sm:px-3 sm:py-2"
      >
        {children}
      </div>
    </div>
  );
}

export type DockTone = "normal" | "active" | "danger" | "ghost";

const toneClasses: Record<DockTone, string> = {
  normal: "bg-surface-600 text-ink hover:bg-surface-600/70",
  active: "bg-accent text-surface-900 hover:bg-accent-hover",
  danger: "bg-red-600 text-white hover:bg-red-700",
  ghost: "text-gray-300 hover:bg-surface-700 hover:text-ink",
};

interface DockButtonProps {
  label: string;
  tone?: DockTone;
  onClick: () => void;
  disabled?: boolean;
  /** Mostra uma dica de atalho no balão (ex.: "Ctrl K"). */
  shortcut?: string;
  /** Esconde o botão em telas estreitas (quando outro botão da tela já faz o mesmo). */
  hideOnPhone?: boolean;
  /** Número vermelho no canto (ex.: mensagens não lidas). Some quando é 0. */
  badge?: number;
  /** Aparência apagada, mas ainda tocável (usado quando o aparelho não consegue a função e o toque explica por quê). */
  dimmed?: boolean;
  children: ReactNode;
}

/** Botão redondo do dock. */
export function DockButton({ label, tone = "normal", onClick, disabled, shortcut, hideOnPhone = false, badge = 0, dimmed = false, children }: DockButtonProps) {
  const text = shortcut ? `${label} (${shortcut})` : label;
  const spoken = badge > 0 ? `${label} (${badge} ${badge === 1 ? "nova" : "novas"})` : label;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={spoken}
      title={text}
      aria-disabled={dimmed || undefined}
      className={`${hideOnPhone ? "hidden sm:flex" : "flex"} relative h-9 w-9 shrink-0 items-center justify-center rounded-full outline-none transition focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-wait disabled:opacity-60 min-[340px]:h-10 min-[340px]:w-10 min-[380px]:h-11 min-[380px]:w-11 sm:h-12 sm:w-12 ${toneClasses[tone]} ${dimmed ? "opacity-50" : ""}`}
    >
      {children}
      {badge > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold leading-none text-white"
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

export function DockDivider() {
  return <span className="mx-0.5 hidden h-7 w-px shrink-0 bg-surface-600 sm:block" aria-hidden="true" />;
}

/** Quem sou eu: o avatar e o nome. Clicar abre a aba Perfil das Configurações. */
export function DockIdentity({ user, onClick, subtitle, hideOnPhone = false }: { user: AuthUser; onClick: () => void; subtitle?: ReactNode; hideOnPhone?: boolean }) {
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        title="Editar perfil e avatar"
        aria-label={`Editar perfil de ${user.displayName}`}
        className={`${hideOnPhone ? "hidden sm:flex" : "flex"} min-w-0 items-center gap-2 rounded-full p-1 pr-1 outline-none transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-ink sm:pr-3`}
      >
        <Avatar avatar={user.avatar} name={user.displayName} frame={user.frame} className="h-9 w-9 text-xs sm:h-10 sm:w-10" />
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-[8rem] truncate text-sm font-semibold leading-tight">{user.displayName}</span>
          <span className="block text-xs leading-tight text-gray-400">{subtitle ?? (user.kind === "guest" ? "Convidado" : "Conta")}</span>
        </span>
      </button>
      {/* só contas: convidado não tem status */}
      {user.kind === "user" && <StatusPicker placement="up" align="left" className={hideOnPhone ? "hidden sm:block" : ""} />}
    </>
  );
}
