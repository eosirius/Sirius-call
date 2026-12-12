// Os temas do Sirius-call. As cores de cada um ficam em styles/themes.css (variáveis CSS); aqui ficam os nomes,
// a escolha salva neste navegador e a aplicação no <html>.

/** Os três temas principais (têm fundo desenhado). São os únicos da tela de escolha antes do login. */
export const THEME_IDS = ["escuro", "azul", "nebulosa"] as const;
export type MainThemeId = (typeof THEME_IDS)[number];

/** Os temas básicos: só cor, sem fundo desenhado. Aparecem só em Configurações > Temas (dentro do app), nunca na tela inicial. */
export const BASIC_THEME_IDS = ["basico-preto", "basico-branco", "basico-azul", "basico-rosa"] as const;
export type BasicThemeId = (typeof BASIC_THEME_IDS)[number];

export type ThemeId = MainThemeId | BasicThemeId;

/** O tema de quem nunca escolheu (e o de quem não tem armazenamento no navegador). */
export const DEFAULT_THEME: ThemeId = "escuro";

/** Chave no navegador. O prefixo "discord-lite:" continua o mesmo de todas as outras chaves do app. */
export const THEME_STORAGE_KEY = "discord-lite:theme";

/** Marca que a pessoa já passou pela tela de escolha do tema (ela aparece uma vez, antes do login). */
export const THEME_CHOSEN_KEY = "discord-lite:theme-chosen";

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  description: string;
  /** O detalhe exclusivo do tema (o fundo desenhado), em uma frase. */
  special: string;
  /** Cor da barra do navegador no celular (a mesma do fundo mais fundo do tema). */
  chrome: string;
}

/** O tema é um dos básicos (só cor)? */
export function isBasicTheme(id: ThemeId): id is BasicThemeId {
  return (BASIC_THEME_IDS as readonly string[]).includes(id);
}

export const THEMES: readonly ThemeInfo[] = [
  {
    id: "escuro",
    name: "Escuro",
    description: "Uma experiência minimalista e discreta, em preto e grafite.",
    special: "Especial: um buraco negro com disco de luz ao fundo (ou a Via Láctea).",
    chrome: "#09090b",
  },
  {
    id: "azul",
    name: "Azul",
    description: "A identidade espacial original do Sirius-call, em azul-marinho e ciano.",
    special: "Especial: a estrela Sirius com o Cão Maior e uma chuva de meteoros azul-clara cruzando o céu.",
    chrome: "#060913",
  },
  {
    id: "nebulosa",
    name: "Nebulosa",
    description: "Uma atmosfera cósmica em tons de vinho, vermelho e rosa neon.",
    special: "Especial: uma nebulosa rosa com pilares de poeira, estrelas nascendo e nuvens de gás se movendo devagar.",
    chrome: "#0e0309",
  },
];

/** Os temas básicos, só de cor (a ordem é a da lista em Configurações > Temas). `light`: o tema é claro. */
export const BASIC_THEMES: readonly (ThemeInfo & { id: BasicThemeId; light: boolean })[] = [
  { id: "basico-preto", name: "Preto", description: "Preto puro e cinzas neutros.", special: "Só cor, sem fundo desenhado.", chrome: "#000000", light: false },
  { id: "basico-branco", name: "Branco", description: "Claro, limpo, com azul de destaque.", special: "Só cor, sem fundo desenhado.", chrome: "#ebeef3", light: true },
  { id: "basico-azul", name: "Azul", description: "Azul-marinho liso, com azul-claro de destaque.", special: "Só cor, sem fundo desenhado.", chrome: "#07122e", light: false },
  { id: "basico-rosa", name: "Rosa", description: "Claro, em tons de rosa.", special: "Só cor, sem fundo desenhado.", chrome: "#fce4f0", light: true },
];

/** O fundo do tema Escuro (ele tem dois à escolha): o buraco negro ou a Via Láctea. Azul e Nebulosa têm um fundo fixo cada. */
export const BACKDROP_IDS = ["buraco-negro", "galaxia"] as const;
export type BackdropId = (typeof BACKDROP_IDS)[number];
export const DEFAULT_BACKDROP: BackdropId = "buraco-negro";
export const BACKDROP_STORAGE_KEY = "discord-lite:theme-backdrop";

export const BACKDROPS: readonly { id: BackdropId; name: string; description: string }[] = [
  { id: "buraco-negro", name: "Buraco negro", description: "Um buraco negro com disco de luz ao fundo." },
  { id: "galaxia", name: "Via Láctea", description: "Um céu estrelado com a faixa da galáxia." },
];

export function isBackdropId(value: unknown): value is BackdropId {
  return typeof value === "string" && (BACKDROP_IDS as readonly string[]).includes(value);
}

export function loadBackdrop(): BackdropId {
  try {
    const saved = localStorage.getItem(BACKDROP_STORAGE_KEY);
    return isBackdropId(saved) ? saved : DEFAULT_BACKDROP;
  } catch {
    return DEFAULT_BACKDROP;
  }
}

export function saveBackdrop(id: BackdropId): void {
  try {
    if (id === DEFAULT_BACKDROP) localStorage.removeItem(BACKDROP_STORAGE_KEY);
    else localStorage.setItem(BACKDROP_STORAGE_KEY, id);
  } catch {
    // Sem armazenamento: tudo bem, só não lembramos da escolha.
  }
}

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && ((THEME_IDS as readonly string[]).includes(value) || (BASIC_THEME_IDS as readonly string[]).includes(value));
}

export function themeInfo(id: ThemeId): ThemeInfo {
  return THEMES.find((t) => t.id === id) ?? BASIC_THEMES.find((t) => t.id === id) ?? THEMES[0];
}

/** O tema salvo neste navegador; valor desconhecido ou sem armazenamento = o padrão. */
export function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(id: ThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
    localStorage.setItem(THEME_CHOSEN_KEY, "1");
  } catch {
    // Sem armazenamento: tudo bem, só não lembramos da escolha.
  }
}

/**
 * A pessoa já escolheu um tema neste navegador (ou app)? Quem escolheu Escuro ou Nebulosa antes desta tela existir
 * já tem o tema salvo e não precisa escolher de novo; só quem nunca escolheu (ou usava o Azul sem salvar) vê a tela.
 */
export function hasChosenTheme(): boolean {
  try {
    return localStorage.getItem(THEME_CHOSEN_KEY) === "1" || isThemeId(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return true; // sem armazenamento a escolha não ficaria salva: pedir toda vez só atrapalharia
  }
}

let switchTimer: number | undefined;

/**
 * Põe o tema no <html> (o CSS faz o resto). Com `animate`, as cores deslizam por ~0,4 s (a classe `theme-switching`
 * só existe nesse intervalo, então a troca não deixa nenhum custo para depois). No primeiro desenho, sem animar.
 */
export function applyTheme(id: ThemeId, animate = false): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  if (animate) {
    root.classList.add("theme-switching");
    window.clearTimeout(switchTimer);
    switchTimer = window.setTimeout(() => root.classList.remove("theme-switching"), 450);
  }

  root.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themeInfo(id).chrome);
}
