import { useId, useState } from "react";
import { avatarPhotoUrl } from "../lib/api";
import { parseAvatar } from "../lib/avatars/descriptor";
import { orionInfo } from "../lib/avatars/orion";

interface AvatarProps {
  /** "p:rigel", "u:<chave>" ou vazio (mostra a inicial do nome). */
  avatar: string | null | undefined;
  /** Nome da pessoa: vira a inicial quando não há avatar. */
  name: string;
  /** Tamanho e tamanho do texto, por exemplo "h-9 w-9 text-xs". */
  className?: string;
}

/** O círculo de uma pessoa: boneco de Órion, foto de perfil ou a inicial do nome. */
export default function Avatar({ avatar, name, className = "h-8 w-8 text-xs" }: AvatarProps) {
  // Cada desenho precisa de ids próprios nos gradientes (dois desenhos iguais na mesma tela não podem dividir os ids).
  const uid = useId().replace(/:/g, "");
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const parsed = parseAvatar(avatar);
  const base = `relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full ${className}`;

  if (parsed?.kind === "preset") {
    const { Art } = orionInfo(parsed.id);
    return (
      <span className={base} aria-hidden="true">
        <svg viewBox="0 0 64 64" className="h-full w-full">
          <Art u={uid} />
        </svg>
      </span>
    );
  }

  // Foto que não carregou (apagada ou sem rede) cai para a inicial.
  if (parsed?.kind === "photo" && failedKey !== parsed.key) {
    return (
      <span className={`${base} bg-surface-600`} aria-hidden="true">
        <img
          src={avatarPhotoUrl(parsed.key)}
          alt=""
          width={160}
          height={160}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailedKey(parsed.key)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }

  return (
    <span className={`${base} bg-star-gradient font-bold uppercase text-white`} aria-hidden="true">
      {name.trim().charAt(0) || "?"}
    </span>
  );
}
