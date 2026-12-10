import { useId } from "react";
import { FRAME_ART } from "../lib/frames/art";
import { frameInfo, parseFrame } from "../lib/frames/catalog";

interface AvatarFrameProps {
  /** Id da moldura ("fw1", "fm3"...). Vazio ou desconhecido = nada é desenhado. */
  frame: string | null | undefined;
  /** Mexe a moldura (só nas molduras animadas). Parado, mostra o mesmo desenho num quadro só. */
  animated?: boolean;
}

/**
 * A moldura desenhada por cima de um avatar. Cobre o avatar e passa 12% da borda para fora:
 * quem usa precisa de um elemento `relative` do tamanho do avatar (veja Avatar.tsx).
 */
export default function AvatarFrame({ frame, animated = false }: AvatarFrameProps) {
  const uid = useId().replace(/:/g, "");
  const id = parseFrame(frame);
  if (!id) return null;
  const Art = FRAME_ART[id];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      className="pointer-events-none absolute left-1/2 top-1/2 h-[124%] w-[124%] -translate-x-1/2 -translate-y-1/2 overflow-visible"
    >
      <Art u={uid} animated={animated && frameInfo(id).animated} />
    </svg>
  );
}
