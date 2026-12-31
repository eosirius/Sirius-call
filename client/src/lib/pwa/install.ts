/**
 * Instalar o Sirius-call como app (PWA). O Chrome do Android avisa uma vez, cedo (`beforeinstallprompt`), que o site pode
 * ser instalado; guardamos esse aviso para o botão "Instalar no celular" poder usá-lo quando a pessoa tocar nele.
 * `listenForInstallPrompt()` precisa rodar logo no início (main.tsx), antes de qualquer tela: o aviso não se repete.
 */

import { isDesktopApp } from "../desktop";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
let started = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function listenForInstallPrompt(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // some o aviso automático do navegador: o botão do app faz esse papel
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installedNow = true;
    notify();
  });
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Um valor simples e estável para o React comparar ("p" = pronto para instalar, "i" = acabou de instalar). */
export function installSnapshot(): string {
  return `${deferred ? "p" : "-"}${installedNow ? "i" : "-"}`;
}

/** O app já está sendo usado instalado (janela própria, sem a barra do navegador). */
export function isRunningInstalled(): boolean {
  if (typeof window === "undefined") return false;
  if (isDesktopApp()) return true; // dentro do app Tauri/Electron: já é um app instalado
  const standaloneIos = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standaloneIos || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

/** Abre o pedido de instalação do navegador. "unavailable" = o navegador não ofereceu (ou já usou) o pedido. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferred;
  if (!event) return "unavailable";
  deferred = null; // cada aviso só pode ser usado uma vez
  notify();
  try {
    await event.prompt();
    const choice = await event.userChoice;
    return choice.outcome;
  } catch {
    return "unavailable";
  }
}
