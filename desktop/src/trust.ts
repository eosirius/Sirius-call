import type { WebFrameMain } from "electron";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Quem pode falar com o processo principal.
 *
 * O app carrega o site do servidor configurado (e a tela local "conectar"). Só essas duas páginas
 * recebem permissões de microfone/câmera/tela e podem usar a ponte do preload. Qualquer outra
 * origem (um link externo, um iframe) é tratada como estranha.
 */
let trustedOrigin: string | null = null;

const connectPageUrl = pathToFileURL(path.join(__dirname, "static", "connect.html")).href;

export function setTrustedOrigin(origin: string | null): void {
  trustedOrigin = origin;
}

export function getTrustedOrigin(): string | null {
  return trustedOrigin;
}

export function getConnectPageUrl(): string {
  return connectPageUrl;
}

function originOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.origin === "null" ? null : parsed.origin;
  } catch {
    return null;
  }
}

/** A URL pertence ao site do servidor configurado? */
export function isAppUrl(url: string): boolean {
  return trustedOrigin !== null && originOf(url) === trustedOrigin;
}

const connectPagePath = path.resolve(fileURLToPath(connectPageUrl));

/** A URL é a tela local de conectar? (ignora ?query e #hash e diferenças de maiúsculas no Windows) */
export function isConnectPageUrl(url: string): boolean {
  if (!url.startsWith("file:")) return false;
  try {
    const candidate = path.resolve(fileURLToPath(url.split(/[?#]/, 1)[0]));
    return process.platform === "win32"
      ? candidate.toLowerCase() === connectPagePath.toLowerCase()
      : candidate === connectPagePath;
  } catch {
    return false;
  }
}

/** Quem enviou a mensagem é a página principal do app (não um iframe)? */
export function isAppFrame(frame: WebFrameMain | null): boolean {
  return frame !== null && frame.parent === null && isAppUrl(frame.url);
}

export function isConnectFrame(frame: WebFrameMain | null): boolean {
  return frame !== null && frame.parent === null && isConnectPageUrl(frame.url);
}
