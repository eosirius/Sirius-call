// Nomes das recompensas de uma conquista, para o toast e a Coleção. A arte e os textos vivem nos catálogos de cada item.

import type { Reward } from "../api";
import { badgeInfo, parseBadge } from "../badges/catalog";
import { bannerInfo, parseBanner } from "../banners/catalog";
import { frameInfo, parseFrame } from "../frames/catalog";
import { boardSound } from "../soundboard/catalog";

const KIND: Record<Reward["type"], string> = { banner: "Banner", frame: "Moldura", badge: "Selo", sound: "Som" };

/** "Banner: Voz de Sirius". Id desconhecido (item novo no servidor, client velho) vira só o tipo. */
export function rewardLabel(reward: Reward): string {
  let name: string | null = null;
  if (reward.type === "banner") {
    const id = parseBanner(reward.id);
    name = id ? bannerInfo(id).name : null;
  } else if (reward.type === "frame") {
    const id = parseFrame(reward.id);
    name = id ? frameInfo(id).name : null;
  } else if (reward.type === "sound") {
    name = boardSound(reward.id)?.label ?? null;
  } else {
    const id = parseBadge(reward.id);
    name = id ? badgeInfo(id).title : null;
  }
  return name ? `${KIND[reward.type]}: ${name}` : KIND[reward.type];
}
