import { session } from "electron";
import { isAppUrl } from "./trust";

/**
 * Permissões do navegador embutido. Só o site do servidor configurado recebe o que uma chamada
 * precisa; todo o resto (geolocalização, notificações, USB...) é negado.
 */
const ALLOWED = new Set([
  "media", // microfone e câmera
  "display-capture", // compartilhar tela
  "speaker-selection", // escolher a saída de som
  "fullscreen",
  "clipboard-sanitized-write", // botão "copiar convite"
]);

export function registerPermissions(): void {
  const ses = session.defaultSession;

  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const url = details.requestingUrl || webContents.getURL();
    callback(ALLOWED.has(permission) && isAppUrl(url));
  });

  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    // A tela local "conectar" não usa nenhuma permissão; só o site do servidor.
    return ALLOWED.has(permission) && isAppUrl(requestingOrigin);
  });
}
