import campeao from "../../assets/stickers/campeao.webp";
import comandante from "../../assets/stickers/comandante.webp";
import guardiao from "../../assets/stickers/guardiao.webp";
import lenda from "../../assets/stickers/lenda.webp";
import mestre from "../../assets/stickers/mestre.webp";
import sombra from "../../assets/stickers/sombra.webp";
import { isHeroId } from "../avatars/heroes";
import { HEAD_TOP, SILHOUETTES } from "./silhouettes";
import type { StickerAvatarId } from "./catalog";

// O "busto" de cada avatar para as figurinhas: o boneco recortado (sem o fundo do retrato), o contorno do recorte branco e as
// cores que os braços e as mãos desenhados em volta precisam (pele e manga). Tudo no sistema de 64 x 64 do retrato.
//  - Os 11 de Órion são desenhados em SVG (lib/avatars/orion.tsx, com `BareContext` ligado: sem céu nem vinheta).
//  - Os 6 de conquista são imagens WebP recortadas do fundo (assets/stickers/, 256 px) a partir das artes de assets/avatars/.
// O contorno (`SILHOUETTES`) e o topo do cabelo (`HEAD_TOP`) saem de lib/stickers/silhouettes.ts.

export interface Bust {
  /** Pele (luz e sombra) das mãos. */
  skin: readonly [string, string];
  /** Cor da roupa (a manga dos braços). */
  sleeve: string;
  /** Os dois olhos, no sistema 64 x 64 (para a máscara de dormir e as lágrimas). */
  eyes: readonly [readonly [number, number], readonly [number, number]];
  /** Onde começa o cabelo (o chapéu de festa senta aqui). */
  top: number;
  /** Contorno do recorte branco. */
  cut: string;
  /** Só os de conquista: a imagem recortada. */
  image?: string;
}

const ORION_EYES = [[26, 31.8], [38, 31.8]] as const;

type Look = Omit<Bust, "cut" | "top">;

const LOOKS: Record<StickerAvatarId, Look> = {
  betelgeuse: { skin: ["#FFEBD8", "#F7B98F"], sleeve: "#B91C1C", eyes: ORION_EYES },
  rigel: { skin: ["#FFFFFF", "#DCEBF7"], sleeve: "#0369A1", eyes: ORION_EYES },
  bellatrix: { skin: ["#FFF1E6", "#F3C9A8"], sleeve: "#4338CA", eyes: ORION_EYES },
  alnilam: { skin: ["#FFF7F0", "#F6D2BD"], sleeve: "#0E7490", eyes: ORION_EYES },
  alnitak: { skin: ["#FFF4F8", "#E9CFE0"], sleeve: "#6D28D9", eyes: ORION_EYES },
  mintaka: { skin: ["#FFF0E2", "#F1BE9B"], sleeve: "#115E59", eyes: ORION_EYES },
  saiph: { skin: ["#FFF6FB", "#EBCDE5"], sleeve: "#7E22CE", eyes: ORION_EYES },
  escura: { skin: ["#F6E3D6", "#D9B49C"], sleeve: "#14121F", eyes: ORION_EYES },
  meissa: { skin: ["#FFEFE2", "#E8BFA3"], sleeve: "#0B1F20", eyes: ORION_EYES },
  hatysa: { skin: ["#FFF3EA", "#EBC9B5"], sleeve: "#334155", eyes: ORION_EYES },
  tabit: { skin: ["#FFEBD0", "#EDB88B"], sleeve: "#92400E", eyes: ORION_EYES },
  campeao: { skin: ["#F0CDAE", "#D9A583"], sleeve: "#1F1B24", eyes: [[26.3, 28.3], [36, 27.8]], image: campeao },
  lenda: { skin: ["#F6D8B6", "#DDB28C"], sleeve: "#2B2418", eyes: [[26.3, 27.8], [36.5, 27.5]], image: lenda },
  mestre: { skin: ["#F2D5B5", "#D8AE8C"], sleeve: "#18281F", eyes: [[25, 29.3], [35, 28]], image: mestre },
  comandante: { skin: ["#EBCDB2", "#D1A98B"], sleeve: "#1B2745", eyes: [[26.8, 28.8], [36.8, 28.5]], image: comandante },
  sombra: { skin: ["#ECD2C3", "#CFA999"], sleeve: "#1B1530", eyes: [[24, 29.8], [34.3, 28]], image: sombra },
  guardiao: { skin: ["#F7E1CD", "#DCB9A0"], sleeve: "#DDE3EC", eyes: [[24.8, 28.5], [36.3, 27.8]], image: guardiao },
};

export function bustOf(avatar: StickerAvatarId): Bust {
  const look = LOOKS[avatar];
  return { ...look, top: HEAD_TOP[avatar] ?? 8, cut: SILHOUETTES[avatar] ?? "", image: isHeroId(avatar) ? look.image : undefined };
}
