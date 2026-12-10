import Avatar from "../Avatar";
import Badge from "../Badge";
import Banner from "../Banner";
import RoleTag from "../RoleTag";
import type { Role } from "../../lib/api";

interface ProfileCardProps {
  name: string;
  avatar: string | null | undefined;
  banner: string | null | undefined;
  /** Moldura do avatar (id) ou vazio. */
  frame?: string | null;
  /** Selo (id) ou vazio. */
  badge?: string | null;
  /** Mexe a moldura (cartões abertos pela pessoa; o padrão é parada). */
  animateFrame?: boolean;
  /** Cargo na constelação (só onde há uma: lista da tripulação). Aparece na linha de baixo, discreto. */
  role?: Role | null;
  /** Linha pequena sob o nome (ex.: "Conta", "Convidado"). */
  subtitle?: string;
  className?: string;
}

/** O cartão de perfil de uma pessoa: banner no alto, avatar por cima da borda e o nome. */
export default function ProfileCard({ name, avatar, banner, frame, badge, animateFrame = true, role, subtitle, className = "" }: ProfileCardProps) {
  return (
    <div className={`overflow-hidden rounded-xl bg-surface-800 ${className}`}>
      <Banner banner={banner} className="h-20 w-full" />
      <div className="flex items-end gap-3 px-3 pb-3">
        <Avatar
          avatar={avatar}
          name={name}
          frame={frame}
          animateFrame={animateFrame}
          className="-mt-8 h-16 w-16 border-4 border-surface-800 text-2xl"
        />
        <div className="min-w-0 pb-0.5">
          <p className="flex min-w-0 items-center gap-1.5 font-semibold">
            <span className="truncate">{name}</span>
            <Badge badge={badge} />
          </p>
          {(role || subtitle) && (
            <p className="flex min-w-0 items-center gap-1 text-xs text-gray-400">
              <RoleTag role={role} showMember className="text-xs" />
              {role && subtitle && <span aria-hidden="true">·</span>}
              {subtitle && <span className="truncate">{subtitle}</span>}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
