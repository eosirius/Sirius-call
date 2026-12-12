// Figurinhas do chat. A arte (SVG) e os textos ficam no client (client/src/lib/stickers/); aqui ficam as REGRAS:
// quais ids existem e quem pode usar cada um.
//
// Dois tipos:
//  - "s:<avatar>.<ação>"   figurinhas livres: cada um dos 17 avatares (os 11 bonecos de Órion e os 6 de conquista) em
//                          cada uma das 12 ações (acenando, joinha, rindo...). Todo mundo pode usar. O "Pacote inicial"
//                          do seletor é uma seleção dessas (só uma forma de mostrar; no servidor todas valem).
//  - "r:<conquista>"       figurinhas RARAS: abrem só para quem ganhou a(s) conquista(s) de `requires`. O desbloqueio é
//                          CALCULADO de `user.achievements` (como em profile/avatarRewards.ts): nada extra para gravar, e quem
//                          já tinha a conquista antes deste recurso já recebe a figurinha.
//
// O servidor confere a posse na hora de enviar (nunca confia no navegador). Para criar uma figurinha rara nova,
// acrescente uma linha em RARE_STICKERS (e a arte dela no client).

import { ACHIEVEMENTS } from "../profile/achievements.js";
import { ACHIEVEMENT_AVATAR_IDS, ORION_IDS } from "../profile/avatars.js";
import type { UserRecord } from "../storage/types.js";

/** Mesma lista do client (client/src/lib/stickers/catalog.ts). */
export const STICKER_ACTIONS = ["oi", "joinha", "haha", "amei", "gg", "zzz", "cafe", "pipoca", "festa", "mic", "game", "foguete"] as const;
export type StickerAction = (typeof STICKER_ACTIONS)[number];

export const STICKER_AVATARS: readonly string[] = [...ORION_IDS, ...ACHIEVEMENT_AVATAR_IDS];

export interface RareSticker {
  /** Sem prefixo: o id completo é "r:<id>". Igual ao id da conquista, ou um nome próprio quando exige várias. */
  id: string;
  /** Conquistas exigidas (todas). */
  requires: readonly string[];
}

/** As conquistas de uso (as de temporada têm prazo e podem nunca mais abrir, então não entram no "todas"). */
const USO_IDS = ACHIEVEMENTS.filter((a) => a.group === "uso").map((a) => a.id);

export const RARE_STICKERS: readonly RareSticker[] = [
  ...ACHIEVEMENTS.map((a) => ({ id: a.id, requires: [a.id] })),
  { id: "constelacao-completa", requires: USO_IDS },
];

const RARE_BY_ID = new Map(RARE_STICKERS.map((r) => [r.id, r]));

/** Confere (na inicialização e nos testes) que toda figurinha rara aponta para conquistas que existem. */
export function validateStickers(): string[] {
  const problems: string[] = [];
  const known = new Set(ACHIEVEMENTS.map((a) => a.id));
  const seen = new Set<string>();
  for (const r of RARE_STICKERS) {
    if (seen.has(r.id)) problems.push(`figurinha rara repetida: ${r.id}`);
    seen.add(r.id);
    if (r.requires.length === 0) problems.push(`figurinha rara ${r.id}: sem conquista exigida`);
    for (const a of r.requires) if (!known.has(a)) problems.push(`figurinha rara ${r.id}: conquista inexistente ${a}`);
  }
  return problems;
}

export type ParsedSticker = { kind: "free"; avatar: string; action: StickerAction } | { kind: "rare"; rare: RareSticker };

/** Lê um id de figurinha. null se o texto não é uma figurinha que existe. */
export function parseSticker(value: unknown): ParsedSticker | null {
  if (typeof value !== "string" || value.length > 64) return null;
  if (value.startsWith("s:")) {
    const [avatar, action, ...rest] = value.slice(2).split(".");
    if (rest.length > 0 || !avatar || !action) return null;
    if (!STICKER_AVATARS.includes(avatar) || !(STICKER_ACTIONS as readonly string[]).includes(action)) return null;
    return { kind: "free", avatar, action: action as StickerAction };
  }
  if (value.startsWith("r:")) {
    const rare = RARE_BY_ID.get(value.slice(2));
    return rare ? { kind: "rare", rare } : null;
  }
  return null;
}

export function isStickerId(value: unknown): value is string {
  return parseSticker(value) !== null;
}

type Earner = Pick<UserRecord, "achievements"> | undefined | null;

export function isRareUnlocked(rare: RareSticker, user: Earner): boolean {
  return rare.requires.every((a) => user?.achievements?.[a] !== undefined);
}

/** Esta conta pode enviar a figurinha? (As livres, qualquer um; as raras, só quem ganhou as conquistas.) */
export function canUseSticker(sticker: ParsedSticker, user: Earner): boolean {
  return sticker.kind === "free" || isRareUnlocked(sticker.rare, user);
}

/** Nome da primeira conquista que ainda falta (para a mensagem de recusa), ou null. */
export function missingForSticker(sticker: ParsedSticker, user: Earner): string | null {
  if (sticker.kind === "free") return null;
  const missing = sticker.rare.requires.find((a) => user?.achievements?.[a] === undefined);
  return missing ? (ACHIEVEMENTS.find((a) => a.id === missing)?.name ?? missing) : null;
}

export interface RareStickerRequirement {
  id: string;
  name: string;
  description: string;
  unlocked: boolean;
  progress: number;
  target: number;
}

export interface RareStickerState {
  id: string;
  unlocked: boolean;
  requires: RareStickerRequirement[];
}

/** O que a aba "Raras" do seletor precisa: cada figurinha, se já abriu e o que falta (com o progresso de cada conquista). */
export function rareStickerOverview(user: UserRecord | undefined | null): RareStickerState[] {
  return RARE_STICKERS.map((r) => ({
    id: r.id,
    unlocked: isRareUnlocked(r, user),
    requires: r.requires.map((id) => {
      const def = ACHIEVEMENTS.find((a) => a.id === id)!;
      const done = user?.achievements?.[id] !== undefined;
      const stat = def.metric === "event" ? (done ? 1 : 0) : (user?.stats?.[def.metric] ?? 0);
      return { id, name: def.name, description: def.description, unlocked: done, progress: Math.min(def.target, done ? def.target : stat), target: def.target };
    }),
  }));
}
