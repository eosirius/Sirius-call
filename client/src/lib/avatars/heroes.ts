import campeao from "../../assets/avatars/campeao.webp";
import comandante from "../../assets/avatars/comandante.webp";
import guardiao from "../../assets/avatars/guardiao.webp";
import lenda from "../../assets/avatars/lenda.webp";
import mestre from "../../assets/avatars/mestre.webp";
import sombra from "../../assets/avatars/sombra.webp";

// Os avatares de conquista ("Recompensas"): seis rapazes de anime de ação, ilustrados em 2D (imagens WebP de 256 px em
// src/assets/avatars/, já recortadas em círculo, com o anel e a aura cósmica na cor da conquista). Só o servidor decide quem
// pode usar cada um (server/src/profile/avatarRewards.ts); aqui ficam a imagem e os nomes. Para trocar a arte, basta
// substituir o arquivo .webp (quadrado, com cantos transparentes ou o círculo já recortado).

/** Mesma lista do servidor (server/src/profile/avatars.ts). */
export const HERO_IDS = ["campeao", "lenda", "mestre", "comandante", "sombra", "guardiao"] as const;
export type HeroId = (typeof HERO_IDS)[number];

export function isHeroId(value: string): value is HeroId {
  return (HERO_IDS as readonly string[]).includes(value);
}

export interface HeroInfo {
  id: HeroId;
  /** Nome do avatar (o título da recompensa). */
  name: string;
  blurb: string;
  /** Cor da aura (realce da escolha). */
  color: string;
  /** Endereço da imagem (o Vite põe um nome com hash no build). */
  image: string;
}

export const HEROES: readonly HeroInfo[] = [
  { id: "campeao", name: "Campeão Cósmico", blurb: "Cabelo espetado, olhar de desafio e jaqueta tática com neon vermelho.", color: "#EF4444", image: campeao },
  { id: "lenda", name: "Lenda da Constelação", blurb: "Loiro de olhar penetrante, casaco escuro com ombreiras douradas.", color: "#FBBF24", image: lenda },
  { id: "mestre", name: "Mestre da Transmissão", blurb: "Sorriso audacioso, fones no pescoço e circuitos verdes.", color: "#34D399", image: mestre },
  { id: "comandante", name: "Comandante da Frota", blurb: "Sério e imponente, de uniforme militar com insígnias azuis.", color: "#38BDF8", image: comandante },
  { id: "sombra", name: "Sombra do Vazio", blurb: "Cabelo bagunçado, sorriso de canto e gola alta com energia violeta.", color: "#A78BFA", image: sombra },
  { id: "guardiao", name: "Guardião Eterno", blurb: "Cabelo prateado, calma de veterano e armadura branca.", color: "#E2E8F0", image: guardiao },
];

export function heroInfo(id: HeroId): HeroInfo {
  return HEROES.find((h) => h.id === id) ?? HEROES[0];
}
