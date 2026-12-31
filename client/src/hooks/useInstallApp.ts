import { useSyncExternalStore } from "react";
import { installSnapshot, isRunningInstalled, promptInstall, subscribeInstall } from "../lib/pwa/install";
import { isIos, isStandalone, isTWA } from "../lib/pwa/mode";
import { platformOf, readSupportEnv } from "../lib/screenShare/support";

/**
 * installed: já está instalado (ou aberto como app).
 * available: o navegador (Chrome do Android) ofereceu a instalação: o botão funciona.
 * manual: Android sem a oferta (outro navegador, ou ela já foi usada): mostrar o passo a passo do menu.
 * unavailable: computador ou iPhone (no computador o caminho é o app de Windows).
 */
export type InstallState = "installed" | "available" | "manual" | "unavailable";

export interface InstallInfo {
  state: InstallState;
  install: () => Promise<"accepted" | "dismissed" | "unavailable">;
  /** Aberto como app instalado (janela própria). */
  isStandalone: boolean;
  /** Aberto por um app da Play Store que embrulha o site (Trusted Web Activity). */
  isTWA: boolean;
  /** iPhone/iPad: não há botão de instalar; o caminho é "Compartilhar > Adicionar à Tela de Início". */
  isIos: boolean;
}

export function useInstallApp(): InstallInfo {
  const snapshot = useSyncExternalStore(subscribeInstall, installSnapshot, () => "--");
  let state: InstallState;
  if (snapshot.includes("i") || isRunningInstalled()) state = "installed";
  else if (snapshot.startsWith("p")) state = "available";
  else if (platformOf(readSupportEnv()) === "android") state = "manual";
  else state = "unavailable";
  return { state, install: promptInstall, isStandalone: isStandalone() || isTWA(), isTWA: isTWA(), isIos: isIos() };
}
