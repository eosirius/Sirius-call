// Acessibilidade visual: alto contraste, texto mais fácil de ler e tamanho do texto. É só visual: o CSS (styles/index.css) olha
// `<html data-contrast="high" data-font="legible" data-text="large|xlarge">`. As escolhas ficam neste navegador (ou app).
// Sem escolha salva, o alto contraste segue o pedido do sistema (`prefers-contrast: more`).

export type TextSize = "normal" | "large" | "xlarge";

export interface A11yPrefs {
  highContrast: boolean;
  /** Fonte mais legível, com mais espaço entre letras, palavras e linhas. */
  legibleText: boolean;
  textSize: TextSize;
}

export const TEXT_SIZES: { id: TextSize; name: string; description: string }[] = [
  { id: "normal", name: "Normal", description: "O tamanho de sempre." },
  { id: "large", name: "Grande", description: "Textos 12% maiores em todo o app." },
  { id: "xlarge", name: "Bem grande", description: "Textos 25% maiores em todo o app." },
];

export const A11Y_STORAGE_KEY = "discord-lite:a11y";

const DEFAULTS: A11yPrefs = { highContrast: false, legibleText: false, textSize: "normal" };

/** O sistema pede mais contraste? (Windows "temas de contraste", macOS "aumentar contraste"...) */
export function systemWantsContrast(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(prefers-contrast: more)").matches;
  } catch {
    return false;
  }
}

/** Lê o que foi salvo (qualquer lixo vira o padrão). Sem `highContrast` salvo, vale o pedido do sistema. */
export function parseA11y(raw: string | null, systemContrast: boolean): A11yPrefs {
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  const o = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  return {
    highContrast: typeof o.highContrast === "boolean" ? o.highContrast : systemContrast,
    legibleText: o.legibleText === true,
    textSize: o.textSize === "large" || o.textSize === "xlarge" ? o.textSize : DEFAULTS.textSize,
  };
}

/** Põe os atributos no <html> (o que está no padrão não deixa atributo). */
export function applyA11y(prefs: A11yPrefs, root: HTMLElement | null = typeof document === "undefined" ? null : document.documentElement): void {
  if (!root) return;
  const set = (name: string, value: string | null) => {
    if (value === null) delete root.dataset[name];
    else root.dataset[name] = value;
  };
  set("contrast", prefs.highContrast ? "high" : null);
  set("font", prefs.legibleText ? "legible" : null);
  set("text", prefs.textSize === "normal" ? null : prefs.textSize);
}

let current: A11yPrefs = DEFAULTS;
const listeners = new Set<() => void>();

/** Lê as escolhas salvas e aplica. Chamado uma vez ao abrir o app (main.tsx), antes do primeiro desenho. */
export function initA11y(): void {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(A11Y_STORAGE_KEY);
  } catch {
    raw = null;
  }
  current = parseA11y(raw, systemWantsContrast());
  applyA11y(current);
}

export function getA11y(): A11yPrefs {
  return current;
}

export function subscribeA11y(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setA11y(patch: Partial<A11yPrefs>): void {
  const next = { ...current, ...patch };
  if (next.highContrast === current.highContrast && next.legibleText === current.legibleText && next.textSize === current.textSize) return;
  current = next;
  try {
    localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Sem armazenamento: vale até fechar o app.
  }
  applyA11y(next);
  for (const listener of [...listeners]) listener();
}
