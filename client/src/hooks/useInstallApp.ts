import { useSyncExternalStore } from "react";
import { installSnapshot, isRunningInstalled, promptInstall, subscribeInstall } from "../lib/pwa/install";
import { platformOf, readSupportEnv } from "../lib/screenShare/support";

/**
 * installed: já está instalado (ou aberto como app).
 * available: o navegador (Chrome do Android) ofereceu a instalação: o botão funciona.
 * manual: Android sem a oferta (outro navegador, ou ela já foi usada): mostrar o passo a passo do menu.
 * unavailable: computador ou iPhone (no computador o caminho é o app de Windows).
 */
export type InstallState = "installed" | "available" | "manual" | "unavailable";

export function useInstallApp(): { state: InstallState; install: () => Promise<"accepted" | "dismissed" | "unavailable"> } {
  const snapshot = useSyncExternalStore(subscribeInstall, installSnapshot, () => "--");
  let state: InstallState;
  if (snapshot.includes("i") || isRunningInstalled()) state = "installed";
  else if (snapshot.startsWith("p")) state = "available";
  else if (platformOf(readSupportEnv()) === "android") state = "manual";
  else state = "unavailable";
  return { state, install: promptInstall };
}
