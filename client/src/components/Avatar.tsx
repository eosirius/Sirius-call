import { useId, useState, type ReactNode } from "react";
import { avatarPhotoUrl } from "../lib/api";
import { parseAvatar } from "../lib/avatars/descriptor";
import { heroInfo, isHeroId } from "../lib/avatars/heroes";
import { orionInfo } from "../lib/avatars/orion";
import { parseFrame } from "../lib/frames/catalog";
import AvatarFrame from "./AvatarFrame";

interface AvatarProps {
  /** "p:rigel", "u:<chave>" ou vazio (mostra a inicial do nome). */
  avatar: string | null | undefined;
  /** Nome da pessoa: vira a inicial quando não há avatar. */
  name: string;
  /** Tamanho e tamanho do texto, por exemplo "h-9 w-9 text-xs". */
  className?: string;
  /** Moldura em volta do avatar ("fw1", "fm3"...). Vazio = sem moldura. */
  frame?: string | null;
  /** Mexe a moldura (só quando ela é animada). Use em tamanhos grandes; no histórico do chat deixe parada. */
  animateFrame?: boolean;
}

/** O círculo de uma pessoa: boneco de Órion, avatar de conquista, foto de perfil ou a inicial do nome. */
export default function Avatar({ avatar, name, className = "h-8 w-8 text-xs", frame, animateFrame = false }: AvatarProps) {
  // Cada desenho precisa de ids próprios nos gradientes (dois desenhos iguais na mesma tela não podem dividir os ids).
  const uid = useId().replace(/:/g, "");
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const parsed = parseAvatar(avatar);
  const framed = parseFrame(frame) !== null;
  const base = `relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full ${className}`;

  // O rosto (boneco, foto ou inicial). `bg` é o fundo de cada um.
  let bg = "bg-star-gradient font-bold uppercase text-white";
  let face: ReactNode = name.trim().charAt(0) || "?";

  if (parsed?.kind === "preset") {
    bg = "";
    if (isHeroId(parsed.id)) {
      // Avatar de conquista: ilustração pronta (imagem WebP, já em círculo, com o anel e a aura na cor da conquista).
      face = (
        <img src={heroInfo(parsed.id).image} alt="" width={256} height={256} decoding="async" draggable={false} className="h-full w-full object-cover" />
      );
    } else {
      const { Art } = orionInfo(parsed.id);
      face = (
        <svg viewBox="0 0 64 64" className="h-full w-full">
          <Art u={uid} />
        </svg>
      );
    }
  } else if (parsed?.kind === "photo" && failedKey !== parsed.key) {
    // Foto que não carregou (apagada ou sem rede) cai para a inicial.
    bg = "bg-surface-600";
    face = (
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
    );
  }

  if (!framed) {
    return (
      <span className={`${base} ${bg}`} aria-hidden="true">
        {face}
      </span>
    );
  }

  // Com moldura: o círculo do rosto fica dentro e a moldura passa um pouco da borda (por isso aqui não há overflow-hidden).
  return (
    <span className={`relative inline-flex shrink-0 select-none rounded-full ${className}`} aria-hidden="true">
      <span className={`absolute inset-0 inline-flex items-center justify-center overflow-hidden rounded-full ${bg}`}>{face}</span>
      <AvatarFrame frame={frame} animated={animateFrame} />
    </span>
  );
}
