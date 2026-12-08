import { useId } from "react";
import { BANNER_ART } from "../lib/banners/art";
import { parseBanner } from "../lib/banners/catalog";

interface BannerProps {
  /** Id do banner ("sirius", "y3"...). Vazio ou desconhecido = fundo padrão da Sirius-call. */
  banner: string | null | undefined;
  /** Tamanho e forma, por exemplo "h-16 w-full". O desenho preenche o espaço (corta o excesso). */
  className?: string;
}

/** A faixa de fundo do cartão de perfil. Desenho em SVG leve; os de 1 a 7 anos se mexem (veja styles/index.css). */
export default function Banner({ banner, className = "h-20 w-full" }: BannerProps) {
  const uid = useId().replace(/:/g, "");
  const id = parseBanner(banner);

  if (!id) {
    return <span aria-hidden="true" className={`block bg-star-gradient opacity-60 ${className}`} />;
  }

  const Art = BANNER_ART[id];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 100"
      preserveAspectRatio="xMidYMid slice"
      className={`block overflow-hidden ${className}`}
    >
      <Art u={uid} />
    </svg>
  );
}
