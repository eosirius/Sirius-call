import { getAndroidBridge } from "../android";
import { isDesktopApp } from "../desktop";

/**
 * Registra o service worker (`public/sw.js`), que deixa o Android oferecer "Instalar app". Só em produção
 * (no `npm run dev` ele atrapalharia o recarregamento) e nunca dentro do app de computador (Electron ou Tauri), que já é um app e usa avisos nativos.
 * Qualquer falha é ignorada: sem o worker o site funciona igual, só não é instalável.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  if (isDesktopApp() || getAndroidBridge() !== null) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
