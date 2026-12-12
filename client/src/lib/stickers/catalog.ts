import { STICKER_IMAGES } from "./images";

// Figurinhas do chat. A arte são imagens WebP com fundo transparente (assets/stickers/, listadas em images.ts); o efeito
// de brilho das raras e as animações ficam em components/stickers/StickerArt.tsx + styles/index.css. As REGRAS (quem pode
// usar cada uma) são do servidor: server/src/chat/stickers.ts (a lista de livres abaixo é espelhada lá).
//
// Dois tipos de id:
//  - "s:<nome>"  livres: todo mundo pode usar. <nome> é o do arquivo (sem ".webp").
//  - "r:<id>"    raras: abrem só para quem ganhou a(s) conquista(s) (o servidor confere e informa o progresso).
// Ids antigos "s:<avatar>.<ação>" (do pacote de bonecos anterior) só existem em mensagens velhas: `legacyFreeName` os traduz.

/** Como a figurinha se mexe (só transform, em loop). Os movimentos estão em styles/index.css (`.stk-img[data-a=...]`). */
export type StickerMotion = "bob" | "wiggle" | "pop" | "shake" | "sway" | "bounce" | "spin" | "twinkle" | "sob" | "laugh" | "float";

export type FreePack = "carinhas" | "textos" | "cosmos";

export interface FreeInfo {
  /** O nome do arquivo. O id completo é "s:<nome>". */
  name: string;
  /** O nome falado (vai no título e no texto alternativo). */
  title: string;
  pack: FreePack;
  motion: StickerMotion;
}

const free = (name: string, title: string, pack: FreePack, motion: StickerMotion): FreeInfo => ({ name, title, pack, motion });

/** As figurinhas livres. Mesmos nomes do servidor (a ordem pode variar: o teste routes14 compara como conjunto). */
export const FREE_STICKERS: readonly FreeInfo[] = [
  free("altair-serio", "Altair sério", "carinhas", "bob"),
  free("altair-bravo", "Altair bravo", "carinhas", "shake"),
  free("altair-confuso", "Altair confuso", "carinhas", "wiggle"),
  free("vega-chorando", "Vega chorando", "carinhas", "sob"),
  free("rigel-serio", "Rigel sério", "carinhas", "bob"),
  free("rigel-oculos", "Rigel de óculos escuros", "carinhas", "bob"),
  free("rigel-reticencias", "Rigel sem palavras", "carinhas", "bob"),
  free("rigel-brilho", "Rigel cheio de energia", "carinhas", "twinkle"),
  free("spica-paz", "Spica piscando com sinal de paz", "carinhas", "wiggle"),
  free("spica-oculos", "Spica de óculos escuros", "carinhas", "bob"),
  free("spica-duvida", "Spica em dúvida", "carinhas", "wiggle"),
  free("antares-sorriso", "Antares com um sorrisão", "carinhas", "bounce"),
  free("antares-rindo", "Antares morrendo de rir", "carinhas", "laugh"),
  free("mira-coracao", "Mira fazendo coração com as mãos", "carinhas", "pop"),
  free("mira-timida", "Mira tímida", "carinhas", "pop"),
  free("mira-brava", "Mira brava", "carinhas", "shake"),
  free("algol-pensativo", "Algol pensativo", "carinhas", "bob"),
  free("algol-facepalm", "Algol com a mão no rosto", "carinhas", "sway"),
  free("algol-susto", "Algol levando um susto", "carinhas", "pop"),
  free("algol-cool", "Algol de óculos escuros", "carinhas", "bob"),
  free("lyra-calma", "Lyra calma", "carinhas", "sway"),
  free("lyra-dormindo", "Lyra dormindo com o gatinho", "carinhas", "sway"),
  free("lyra-surpresa", "Lyra surpresa", "carinhas", "pop"),
  free("lyra-soneca", "Lyra tirando uma soneca", "carinhas", "sway"),
  free("lyra-amor", "Lyra abraçada num coração", "carinhas", "pop"),
  free("lyra-emburrada", "Lyra emburrada", "carinhas", "shake"),
  free("oi", "Oi!", "carinhas", "bounce"),
  free("cafe", "Café", "carinhas", "bob"),
  free("gg", "GG", "textos", "pop"),
  free("boa", "Boa!", "textos", "bob"),
  free("valeu", "Valeu!", "textos", "pop"),
  free("kkkk", "Kkkk", "textos", "laugh"),
  free("afk", "Tô AFK", "textos", "sway"),
  free("brb", "Brb", "textos", "bob"),
  free("socorro", "Socorro!", "textos", "shake"),
  free("obrigado", "Muito obrigado!", "textos", "pop"),
  free("gato-estiloso", "Gato de óculos escuros", "cosmos", "bob"),
  free("planeta", "Planeta", "cosmos", "sway"),
  free("astronauta", "Astronauta mandando joinha", "cosmos", "float"),
];

export const FREE_PACKS: readonly { id: FreePack | "tudo"; label: string }[] = [
  { id: "tudo", label: "Tudo" },
  { id: "carinhas", label: "Carinhas" },
  { id: "textos", label: "Textos" },
  { id: "cosmos", label: "Cosmos" },
];

const FREE_BY_NAME = new Map(FREE_STICKERS.map((f) => [f.name, f]));

export const freeStickerId = (name: string): string => `s:${name}`;

/** Os destaques do começo do seletor ("Tudo"): uma mistura de reações, textos e cosmos. */
export const HIGHLIGHT_NAMES: readonly string[] = [
  "oi", "gg", "boa", "valeu", "kkkk", "antares-rindo", "mira-coracao", "lyra-amor",
  "cafe", "altair-bravo", "vega-chorando", "algol-susto", "rigel-oculos", "spica-paz", "afk", "brb",
];

// ---- Raras ----------------------------------------------------------------------------------------

/** 1 = brilho na cor do tema; 2 = dourada; 3 = lendária (arco-íris girando). */
export type RareTier = 1 | 2 | 3;

export interface RareInfo {
  /** O id completo: "r:<id>". O <id> é o da conquista (ou um nome próprio quando exige várias). */
  id: string;
  /** O nome do arquivo da imagem. */
  image: string;
  /** O título (o nome da conquista). */
  name: string;
  /** A cena, em palavras. */
  scene: string;
  /** O contexto: o que a figurinha representa. */
  context: string;
  tier: RareTier;
}

export const RARE_STICKERS: readonly RareInfo[] = [
  { id: "r:voz-1h", image: "vega-paz", name: "Primeira Conversa", scene: "Vega de fone de ouvido, piscando e fazendo sinal de paz.", context: "Marco de voz: a primeira hora em chamadas com mais gente.", tier: 1 },
  { id: "r:voz-10h", image: "buraco-negro", name: "Papo de Constelação", scene: "Um buraco negro em espiral, engolindo as horas de conversa.", context: "Marco de voz: 10 horas conversando em chamadas.", tier: 2 },
  { id: "r:voz-50h", image: "sirius", name: "Rádio Sirius", scene: "A estrela Sirius brilhando no escuro: a voz da constelação.", context: "Marco de voz: 50 horas em chamadas.", tier: 3 },
  { id: "r:live-10min", image: "antares-mandou-bem", name: "No Ar", scene: "Antares de óculos pixelados: mandou bem na primeira transmissão.", context: "Marco de transmissão: a primeira transmissão de tela (10 minutos).", tier: 1 },
  { id: "r:live-5h", image: "antares-chamas", name: "Sinal Forte", scene: "Antares em chamas, com o sinal no máximo.", context: "Marco de transmissão: 5 horas transmitindo a tela.", tier: 2 },
  { id: "r:watch-5h", image: "mira-apaixonada", name: "Plateia", scene: "Mira apaixonada, soltando corações para quem transmite.", context: "Marco de plateia: 5 horas assistindo às transmissões dos amigos.", tier: 1 },
  { id: "r:chat-100", image: "vega-ideia", name: "Tagarela", scene: "Vega com uma ideia brilhante na ponta da língua.", context: "Marco de chat: 100 mensagens enviadas.", tier: 1 },
  { id: "r:chat-1000", image: "trofeu", name: "Cronista Estelar", scene: "O troféu dourado de quem já mandou mil mensagens.", context: "Marco de chat: 1.000 mensagens enviadas.", tier: 2 },
  { id: "r:dias-7", image: "algol-espiando", name: "Presença", scene: "Algol espiando por cima da borda: sempre por aqui.", context: "Marco de constância: o app usado em 7 dias diferentes.", tier: 1 },
  { id: "r:dias-30", image: "altair-rei", name: "Constância", scene: "Altair de coroa: o rei da constância.", context: "Marco de constância: o app usado em 30 dias diferentes.", tier: 2 },
  { id: "r:pioneiro-2026", image: "altair-estrela", name: "Pioneiros 2026", scene: "Altair abraçado a uma estrela só dele.", context: "Conquista de temporada: 3 horas em chamadas até o fim de 2026.", tier: 2 },
  { id: "r:reveillon-2026", image: "spica-encantada", name: "Réveillon 2026", scene: "Spica de olhos brilhando, encantada com a virada.", context: "Conquista de evento: estar numa chamada na virada de 2026 para 2027.", tier: 2 },
  { id: "r:constelacao-completa", image: "joinha-ouro", name: "Constelação Completa", scene: "O Comandante dourado mandando um joinha, cercado de estrelas.", context: "A mais rara: todas as conquistas de uso.", tier: 3 },
];

const RARE_BY_ID = new Map(RARE_STICKERS.map((r) => [r.id, r]));

export function rareInfo(id: string): RareInfo | null {
  return RARE_BY_ID.get(id) ?? null;
}

// ---- Leitura de um id ------------------------------------------------------------------------------

/** Pacote antigo ("s:<avatar>.<ação>"): cada ação vira a figurinha nova mais parecida. */
const LEGACY_BY_ACTION: Readonly<Record<string, string>> = {
  oi: "oi",
  joinha: "astronauta",
  haha: "kkkk",
  amei: "mira-coracao",
  gg: "gg",
  zzz: "lyra-soneca",
  cafe: "cafe",
  pipoca: "boa",
  festa: "valeu",
  mic: "brb",
  game: "antares-sorriso",
  foguete: "astronauta",
};

export function legacyFreeName(id: string): string | null {
  if (!id.startsWith("s:")) return null;
  const [avatar, action, ...rest] = id.slice(2).split(".");
  if (rest.length > 0 || !avatar || !action) return null;
  return LEGACY_BY_ACTION[action] ?? null;
}

export type ParsedSticker = { kind: "free"; info: FreeInfo; legacy: boolean } | { kind: "rare"; rare: RareInfo };

export function parseStickerId(id: string | null | undefined): ParsedSticker | null {
  if (!id) return null;
  if (id.startsWith("s:")) {
    const info = FREE_BY_NAME.get(id.slice(2));
    if (info) return { kind: "free", info, legacy: false };
    const legacy = legacyFreeName(id);
    const mapped = legacy ? FREE_BY_NAME.get(legacy) : undefined;
    return mapped ? { kind: "free", info: mapped, legacy: true } : null;
  }
  const rare = rareInfo(id);
  return rare ? { kind: "rare", rare } : null;
}

/** A URL da imagem de uma figurinha (pelo nome do arquivo). */
export function stickerImageUrl(image: string): string | null {
  return STICKER_IMAGES[image] ?? null;
}

/** O nome falado da figurinha: "Altair sério" ou "Rara: Primeira Conversa". */
export function stickerTitle(id: string | null | undefined): string {
  const parsed = parseStickerId(id);
  if (!parsed) return "Figurinha";
  return parsed.kind === "rare" ? `Rara: ${parsed.rare.name}` : parsed.info.title;
}
