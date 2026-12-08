import Avatar from "../Avatar";
import Banner from "../Banner";

interface ProfileCardProps {
  name: string;
  avatar: string | null | undefined;
  banner: string | null | undefined;
  /** Linha pequena sob o nome (ex.: "Conta", "Convidado"). */
  subtitle?: string;
  className?: string;
}

/** O cartão de perfil de uma pessoa: banner no alto, avatar por cima da borda e o nome. */
export default function ProfileCard({ name, avatar, banner, subtitle, className = "" }: ProfileCardProps) {
  return (
    <div className={`overflow-hidden rounded-xl bg-surface-800 ${className}`}>
      <Banner banner={banner} className="h-20 w-full" />
      <div className="flex items-end gap-3 px-3 pb-3">
        <Avatar avatar={avatar} name={name} className="-mt-8 h-16 w-16 border-4 border-surface-800 text-2xl" />
        <div className="min-w-0 pb-0.5">
          <p className="truncate font-semibold">{name}</p>
          {subtitle && <p className="truncate text-xs text-gray-400">{subtitle}</p>}
        </div>
      </div>
    </div>
  );
}
