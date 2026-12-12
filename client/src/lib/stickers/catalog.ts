import { HERO_IDS, heroInfo, type HeroId } from "../avatars/heroes";
import { ORION_IDS, orionInfo, type OrionId } from "../avatars/orion";

// Figurinhas do chat. A arte (SVG) fica em components/stickers/StickerArt.tsx; aqui ficam as listas, os nomes e as
// descrições das cenas. As REGRAS (quem pode usar cada uma) são do servidor: server/src/chat/stickers.ts.
//
// Dois tipos de id:
//  - "s:<avatar>.<ação>"  livres: cada um dos 17 avatares (11 de Órion + 6 de conquista) em cada uma das 12 ações.
//  - "r:<id>"             raras: abrem só para quem ganhou a(s) conquista(s) (o servidor confere e informa o progresso).

/** Mesma lista do servidor (server/src/chat/stickers.ts). */
export const STICKER_ACTIONS = ["oi", "joinha", "haha", "amei", "gg", "zzz", "cafe", "pipoca", "festa", "mic", "game", "foguete"] as const;
export type StickerAction = (typeof STICKER_ACTIONS)[number];

export type StickerAvatarId = OrionId | HeroId;
export const STICKER_AVATARS: readonly StickerAvatarId[] = [...ORION_IDS, ...HERO_IDS];

export interface ActionInfo {
  id: StickerAction;
  /** O texto curto da faixa da figurinha. */
  caption: string;
  /** A cena, em palavras (aparece no nome e na descrição da figurinha). */
  scene: string;
}

export const ACTIONS: Record<StickerAction, ActionInfo> = {
  oi: { id: "oi", caption: "Oi!", scene: "acenando um oi" },
  joinha: { id: "joinha", caption: "Joinha!", scene: "mandando um joinha" },
  haha: { id: "haha", caption: "Haha!", scene: "chorando de rir" },
  amei: { id: "amei", caption: "Amei!", scene: "soltando corações" },
  gg: { id: "gg", caption: "GG!", scene: "erguendo o troféu de GG" },
  zzz: { id: "zzz", caption: "Zzz...", scene: "dormindo" },
  cafe: { id: "cafe", caption: "Café!", scene: "tomando um café" },
  pipoca: { id: "pipoca", caption: "Pipoca!", scene: "comendo pipoca, só assistindo" },
  festa: { id: "festa", caption: "Festa!", scene: "de chapéu de festa" },
  mic: { id: "mic", caption: "No mic!", scene: "falando no microfone" },
  game: { id: "game", caption: "Bora!", scene: "de controle na mão, pronto para jogar" },
  foguete: { id: "foguete", caption: "Decolou!", scene: "decolando num foguete" },
};

export function avatarName(avatar: StickerAvatarId): string {
  return (ORION_IDS as readonly string[]).includes(avatar) ? orionInfo(avatar as OrionId).name : heroInfo(avatar as HeroId).name;
}

export function avatarColor(avatar: StickerAvatarId): string {
  return (ORION_IDS as readonly string[]).includes(avatar) ? orionInfo(avatar as OrionId).color : heroInfo(avatar as HeroId).color;
}

export const freeStickerId = (avatar: StickerAvatarId, action: StickerAction): string => `s:${avatar}.${action}`;

/** O "Pacote inicial": 24 figurinhas variadas, com todos os avatares, para quem quer só escolher e mandar. */
export const STARTER_PACK: readonly string[] = [
  ["betelgeuse", "foguete"], ["rigel", "joinha"], ["bellatrix", "amei"], ["alnilam", "gg"], ["alnitak", "cafe"], ["mintaka", "haha"],
  ["saiph", "festa"], ["escura", "zzz"], ["meissa", "oi"], ["hatysa", "pipoca"], ["tabit", "game"], ["campeao", "gg"],
  ["lenda", "festa"], ["mestre", "mic"], ["comandante", "joinha"], ["sombra", "zzz"], ["guardiao", "oi"], ["rigel", "oi"],
  ["bellatrix", "pipoca"], ["saiph", "game"], ["escura", "amei"], ["mintaka", "mic"], ["tabit", "haha"], ["alnitak", "joinha"],
].map(([avatar, action]) => freeStickerId(avatar as StickerAvatarId, action as StickerAction));

// ---- Raras ----------------------------------------------------------------------------------------

export interface RareInfo {
  /** O id completo: "r:<id>". O <id> é o da conquista (ou um nome próprio quando exige várias). */
  id: string;
  /** O avatar que aparece na figurinha. */
  avatar: StickerAvatarId;
  /** O título (o nome da conquista) e o texto da faixa. */
  name: string;
  /** A cena, em palavras. */
  scene: string;
  /** O contexto: o que a figurinha representa. */
  context: string;
}

export const RARE_STICKERS: readonly RareInfo[] = [
  { id: "r:voz-1h", avatar: "rigel", name: "Primeira Conversa", scene: "Rigel de headset, dizendo \"Alô?\" no primeiro papo em chamada.", context: "Marco de voz: a primeira hora em chamadas com mais gente." },
  { id: "r:voz-10h", avatar: "comandante", name: "Papo de Constelação", scene: "O Comandante da Frota diante do painel de comando, com o mapa de estrelas ao fundo.", context: "Marco de voz: 10 horas conversando em chamadas." },
  { id: "r:voz-50h", avatar: "campeao", name: "Rádio Sirius", scene: "O Campeão Cósmico ao lado da torre de rádio, transmitindo ondas pelo céu.", context: "Marco de voz: 50 horas em chamadas. A voz da constelação." },
  { id: "r:live-10min", avatar: "betelgeuse", name: "No Ar", scene: "Betelgeuse com a placa vermelha de \"NO AR\" acesa.", context: "Marco de transmissão: a primeira transmissão de tela (10 minutos)." },
  { id: "r:live-5h", avatar: "mestre", name: "Sinal Forte", scene: "O Mestre da Transmissão com a antena parabólica e o sinal no máximo.", context: "Marco de transmissão: 5 horas transmitindo a tela." },
  { id: "r:watch-5h", avatar: "bellatrix", name: "Plateia", scene: "Bellatrix com o balde de pipoca e o ingresso VIP, só assistindo o show.", context: "Marco de plateia: 5 horas assistindo às transmissões dos amigos." },
  { id: "r:chat-100", avatar: "sombra", name: "Tagarela", scene: "A Sombra do Vazio cercada de balões de conversa.", context: "Marco de chat: 100 mensagens enviadas." },
  { id: "r:chat-1000", avatar: "alnilam", name: "Cronista Estelar", scene: "Alnilam com o pergaminho e a pena, registrando a história da constelação.", context: "Marco de chat: 1.000 mensagens enviadas." },
  { id: "r:dias-7", avatar: "alnitak", name: "Presença", scene: "Alnitak mostrando o calendário com 7 dias marcados.", context: "Marco de constância: o app usado em 7 dias diferentes." },
  { id: "r:dias-30", avatar: "lenda", name: "Constância", scene: "A Lenda da Constelação com o calendário de 30 dias e a chama acesa.", context: "Marco de constância: o app usado em 30 dias diferentes." },
  { id: "r:pioneiro-2026", avatar: "mintaka", name: "Pioneiros 2026", scene: "Mintaka fincando a bandeira de 2026 num planeta novo.", context: "Conquista de temporada: 3 horas em chamadas até o fim de 2026." },
  { id: "r:reveillon-2026", avatar: "saiph", name: "Réveillon 2026", scene: "Saiph brindando debaixo dos fogos da virada.", context: "Conquista de evento: estar numa chamada na virada de 2026 para 2027." },
  { id: "r:constelacao-completa", avatar: "guardiao", name: "Constelação Completa", scene: "O Guardião Eterno coroado, cercado pelas estrelas de todas as conquistas.", context: "A mais rara: todas as conquistas de uso." },
];

const RARE_BY_ID = new Map(RARE_STICKERS.map((r) => [r.id, r]));

export function rareInfo(id: string): RareInfo | null {
  return RARE_BY_ID.get(id) ?? null;
}

// ---- Leitura de um id ------------------------------------------------------------------------------

export type ParsedSticker =
  | { kind: "free"; avatar: StickerAvatarId; action: StickerAction }
  | { kind: "rare"; rare: RareInfo };

export function parseStickerId(id: string | null | undefined): ParsedSticker | null {
  if (!id) return null;
  if (id.startsWith("s:")) {
    const [avatar, action, ...rest] = id.slice(2).split(".");
    if (rest.length > 0 || !(STICKER_AVATARS as readonly string[]).includes(avatar) || !(STICKER_ACTIONS as readonly string[]).includes(action)) return null;
    return { kind: "free", avatar: avatar as StickerAvatarId, action: action as StickerAction };
  }
  const rare = rareInfo(id);
  return rare ? { kind: "rare", rare } : null;
}

/** O nome falado da figurinha: "Rigel · acenando um oi" ou "Rara: Primeira Conversa". */
export function stickerTitle(id: string | null | undefined): string {
  const parsed = parseStickerId(id);
  if (!parsed) return "Figurinha";
  if (parsed.kind === "rare") return `Rara: ${parsed.rare.name}`;
  return `${avatarName(parsed.avatar)} ${ACTIONS[parsed.action].scene}`;
}
