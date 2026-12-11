import { heroInfo, isHeroId, type HeroId } from "./heroes";
import { isOrionId, orionInfo, type OrionId } from "./orion";

// Um "preset" é qualquer boneco pronto (avatar "p:<id>"): os livres de orion.tsx (desenhados em SVG) e os de conquista de
// heroes.ts (imagens ilustradas).

export type PresetId = OrionId | HeroId;

export function isPresetId(value: string): value is PresetId {
  return isOrionId(value) || isHeroId(value);
}

export interface PresetInfo {
  id: PresetId;
  name: string;
  blurb: string;
  color: string;
}

export function presetInfo(id: PresetId): PresetInfo {
  return isHeroId(id) ? heroInfo(id) : orionInfo(id);
}
