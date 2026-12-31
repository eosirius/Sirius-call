// Densidade das mensagens do chat: "comfortable" (padrão, espaçosa) ou "compact" (mais mensagens na tela).
// É só visual: o CSS (styles/index.css) olha `<html data-density="compact">`. A escolha fica neste navegador.

export type Density = "comfortable" | "compact";

export const DENSITY_OPTIONS: { id: Density; name: string; description: string }[] = [
  { id: "comfortable", name: "Confortável", description: "Mais espaço entre as mensagens e avatares maiores. É o padrão." },
  { id: "compact", name: "Compacto", description: "Mensagens mais juntinhas e avatares menores: cabe mais conversa na tela." },
];

const STORAGE_KEY = "discord-lite:density";

export function loadDensity(): Density {
  try {
    return localStorage.getItem(STORAGE_KEY) === "compact" ? "compact" : "comfortable";
  } catch {
    return "comfortable";
  }
}

let current: Density = "comfortable";
const listeners = new Set<() => void>();

/** Põe `data-density` no <html> (só o modo compacto marca; o confortável é a ausência do atributo). */
export function applyDensity(density: Density): void {
  if (typeof document === "undefined") return;
  if (density === "compact") document.documentElement.dataset.density = "compact";
  else delete document.documentElement.dataset.density;
}

/** Lê a escolha salva e aplica. Chamado uma vez ao abrir o app (main.tsx). */
export function initDensity(): void {
  current = loadDensity();
  applyDensity(current);
}

export function getDensity(): Density {
  return current;
}

export function subscribeDensity(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setDensity(density: Density): void {
  if (density === current) return;
  current = density;
  try {
    if (density === "compact") localStorage.setItem(STORAGE_KEY, "compact");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento: vale até fechar o app.
  }
  applyDensity(density);
  for (const listener of [...listeners]) listener();
}
