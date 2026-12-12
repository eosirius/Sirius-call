// Figurinhas do chat. A arte (imagens WebP) e os textos ficam no client (client/src/lib/stickers/); aqui ficam as REGRAS:
// quais ids existem e quem pode usar cada um.
//
// Dois tipos:
//  - "s:<nome>"            figurinhas livres: as do pacote (rostinhos dos personagens, textos como "GG" e "Valeu!", cosmos).
//                          Todo mundo pode usar. O <nome> é o nome do arquivo da imagem (sem ".webp").
//  - "r:<conquista>"       figurinhas RARAS: abrem só para quem ganhou a(s) conquista(s) de `requires`. O desbloqueio é
//                          CALCULADO de `user.achievements` (como em profile/avatarRewards.ts): nada extra para gravar, e quem
//                          já tinha a conquista antes deste recurso já recebe a figurinha.
//
// Mensagens antigas com o formato "s:<avatar>.<ação>" (do pacote de bonecos anterior) continuam guardadas e o app as mostra
// como uma figurinha equivalente, mas NÃO se pode mais enviá-las (parseSticker devolve null).
//
// O servidor confere a posse na hora de enviar (nunca confia no navegador). Para criar uma figurinha rara nova,
// acrescente uma linha em RARE_STICKERS (e a arte dela no client). A lista FREE_STICKERS é espelhada em
// client/src/lib/stickers/catalog.ts: o teste routes14 confere que as duas combinam.

import { ACHIEVEMENTS } from "../profile/achievements.js";
import type { UserRecord } from "../storage/types.js";

/** As figurinhas livres (as que não são raras). Mesma lista do client. */
export const FREE_STICKERS: readonly string[] = [
  "altair-serio", "altair-bravo", "altair-confuso",
  "vega-chorando",
  "rigel-serio", "rigel-oculos", "rigel-reticencias", "rigel-brilho",
  "spica-paz", "spica-oculos", "spica-duvida",
  "antares-sorriso", "antares-rindo",
  "mira-coracao", "mira-timida", "mira-brava",
  "algol-pensativo", "algol-facepalm", "algol-susto", "algol-cool",
  "lyra-calma", "lyra-dormindo", "lyra-surpresa", "lyra-soneca", "lyra-amor", "lyra-emburrada",
  "gg", "boa", "valeu", "kkkk", "afk", "brb", "socorro", "obrigado",
  "gato-estiloso", "planeta", "astronauta", "oi", "cafe",
];

const FREE_SET = new Set(FREE_STICKERS);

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
  for (const name of FREE_STICKERS) {
    if (seen.has(`s:${name}`)) problems.push(`figurinha livre repetida: ${name}`);
    seen.add(`s:${name}`);
  }
  for (const r of RARE_STICKERS) {
    if (seen.has(r.id)) problems.push(`figurinha rara repetida: ${r.id}`);
    seen.add(r.id);
    if (r.requires.length === 0) problems.push(`figurinha rara ${r.id}: sem conquista exigida`);
    for (const a of r.requires) if (!known.has(a)) problems.push(`figurinha rara ${r.id}: conquista inexistente ${a}`);
  }
  return problems;
}

export type ParsedSticker = { kind: "free"; name: string } | { kind: "rare"; rare: RareSticker };

/** Lê um id de figurinha. null se o texto não é uma figurinha que existe (os ids do pacote antigo também dão null). */
export function parseSticker(value: unknown): ParsedSticker | null {
  if (typeof value !== "string" || value.length > 64) return null;
  if (value.startsWith("s:")) {
    const name = value.slice(2);
    return FREE_SET.has(name) ? { kind: "free", name } : null;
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
