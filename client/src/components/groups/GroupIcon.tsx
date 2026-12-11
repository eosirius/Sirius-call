import { useId, useState } from "react";
import { avatarPhotoUrl } from "../../lib/api";
import { isUniverseId, universeInfo } from "../../lib/groups/universe";
import ConstellationGlyph from "../shell/ConstellationGlyph";

/** "g:sol" -> galeria; "u:<chave>" -> foto enviada; qualquer outra coisa -> sem foto. */
export type ParsedGroupIcon = { kind: "gallery"; id: Parameters<typeof universeInfo>[0] } | { kind: "photo"; key: string } | null;

const PHOTO_KEY = /^[a-f0-9]{24}$/;

export function parseGroupIcon(value: string | null | undefined): ParsedGroupIcon {
  if (!value) return null;
  if (value.startsWith("g:")) {
    const id = value.slice(2);
    return isUniverseId(id) ? { kind: "gallery", id } : null;
  }
  if (value.startsWith("u:")) {
    const key = value.slice(2);
    return PHOTO_KEY.test(key) ? { kind: "photo", key } : null;
  }
  return null;
}

interface GroupIconProps {
  /** O id do grupo: dá a figura de constelação quando não há foto. */
  groupId: string;
  icon: string | null | undefined;
  /** Tamanho da figura de constelação (quando não há foto). */
  glyphClassName?: string;
  /** Tamanho da caixa quando há foto ou ilustração (por exemplo "h-10 w-10"). A caixa é um quadrado de cantos arredondados. */
  boxClassName?: string;
}

/**
 * A imagem de uma constelação: a foto enviada pelo Comandante, uma ilustração da galeria do universo ou, sem nenhuma das duas,
 * a figura de constelação de sempre (estrelas ligadas, na cor do texto).
 */
export default function GroupIcon({ groupId, icon, glyphClassName = "h-6 w-6", boxClassName = "h-10 w-10" }: GroupIconProps) {
  const uid = useId().replace(/:/g, "");
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const parsed = parseGroupIcon(icon);

  if (parsed?.kind === "gallery") {
    const { Art } = universeInfo(parsed.id);
    return (
      <span className={`block shrink-0 overflow-hidden rounded-xl ${boxClassName}`}>
        <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
          <Art u={uid} />
        </svg>
      </span>
    );
  }
  if (parsed?.kind === "photo" && failedKey !== parsed.key) {
    return (
      <span className={`block shrink-0 overflow-hidden rounded-xl bg-surface-600 ${boxClassName}`}>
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
  return <ConstellationGlyph seed={groupId} className={glyphClassName} />;
}

/** True se a constelação tem foto ou ilustração (e não só a figura padrão): quem desenha o botão usa isto para tirar o respiro em volta. */
export function hasGroupImage(icon: string | null | undefined): boolean {
  return parseGroupIcon(icon) !== null;
}
