// Os temas do Sirius-call. As cores de cada um ficam em styles/themes.css (variáveis CSS); aqui ficam os nomes,
// a escolha salva neste navegador e a aplicação no <html>.

export const THEME_IDS = ["escuro", "azul", "nebulosa"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

/** O tema de quem nunca escolheu (e o de quem não tem armazenamento no navegador). */
export const DEFAULT_THEME: ThemeId = "azul";

/** Chave no navegador. O prefixo "discord-lite:" continua o mesmo de todas as outras chaves do app. */
export const THEME_STORAGE_KEY = "discord-lite:theme";

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  description: string;
  /** Cor da barra do navegador no celular (a mesma do fundo mais fundo do tema). */
  chrome: string;
}

export const THEMES: readonly ThemeInfo[] = [
  { id: "escuro", name: "Escuro", description: "Uma experiência minimalista e discreta, em preto e grafite.", chrome: "#09090b" },
  { id: "azul", name: "Azul (padrão)", description: "A identidade espacial original do Sirius-call, em azul-marinho e ciano.", chrome: "#060913" },
  { id: "nebulosa", name: "Nebulosa", description: "Uma atmosfera cósmica em tons de vinho, vermelho e rosa neon.", chrome: "#0e0309" },
];

/** O fundo do tema Escuro (só ele tem fundo desenhado): o buraco negro ou a Via Láctea. */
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
  return typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);
}

export function themeInfo(id: ThemeId): ThemeInfo {
  return THEMES.find((t) => t.id === id) ?? THEMES[1];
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
    if (id === DEFAULT_THEME) localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Sem armazenamento: tudo bem, só não lembramos da escolha.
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
