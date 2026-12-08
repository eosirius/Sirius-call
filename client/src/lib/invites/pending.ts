import { normalizeInviteInput } from "./code";

// Um link de convite (…/?convite=CÓDIGO) abre o site antes de a pessoa estar logada. Guardamos o código
// até ela entrar: aí o app a coloca no grupo sozinho. Fica só na aba aberta (sessionStorage).

const KEY = "discord-lite:pending-invite";
let memory: string | null = null; // reserva, caso o navegador não deixe usar sessionStorage

/** Chame uma vez ao abrir o site: lê o código do endereço e o tira de lá, para não ficar na barra nem ser reutilizado. */
export function capturePendingInviteFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    const raw = url.searchParams.get("convite");
    if (raw === null) return;

    url.searchParams.delete("convite");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);

    const code = normalizeInviteInput(raw);
    if (code) setPendingInvite(code);
  } catch {
    // Endereço estranho: ignora.
  }
}

function setPendingInvite(code: string): void {
  memory = code;
  try {
    sessionStorage.setItem(KEY, code);
  } catch {
    // Sem sessionStorage: vale só até recarregar a página.
  }
}

export function getPendingInvite(): string | null {
  try {
    return sessionStorage.getItem(KEY) ?? memory;
  } catch {
    return memory;
  }
}

export function clearPendingInvite(): void {
  memory = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nada a fazer
  }
}
