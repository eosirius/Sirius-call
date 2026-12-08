import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

/** Escolhas do app guardadas em `userData/config.json`. */
interface StoredConfig {
  /** Endereço (origem) do servidor Sirius-call que o app abre. */
  serverUrl?: string;
  /** Windows: captura janelas pelo modo clássico, sem a borda amarela do Windows. */
  avoidCaptureBorder?: boolean;
}

function configFile(): string {
  return path.join(app.getPath("userData"), "config.json");
}

/** Só "localhost" pode usar http: o navegador só libera microfone e câmera em https ou localhost. */
function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/**
 * Transforma o que a pessoa digitou na origem do servidor ("https://meu-app.onrender.com").
 * Devolve null se não for um endereço aceitável. Caminho, busca e # são descartados.
 */
export function normalizeServerUrl(input: string): string | null {
  let raw = input.trim();
  if (!raw) return null;

  // Sem esquema: assume https (ou http só para localhost)
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(raw);
    raw = (local ? "http://" : "https://") + raw;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (url.protocol === "https:") return url.origin;
  if (url.protocol === "http:" && isLocalHost(url.hostname)) return url.origin;
  return null;
}

function readStored(): StoredConfig {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(configFile(), "utf8"));
    return parsed && typeof parsed === "object" ? (parsed as StoredConfig) : {};
  } catch {
    return {};
  }
}

/** Grava só os campos informados e preserva os outros (ex.: trocar o servidor não apaga o resto). */
function writeStored(patch: StoredConfig): void {
  try {
    fs.mkdirSync(path.dirname(configFile()), { recursive: true });
    fs.writeFileSync(configFile(), JSON.stringify({ ...readStored(), ...patch }, null, 2));
  } catch {
    // Sem permissão de escrita: o app funciona nesta sessão e pergunta de novo na próxima.
  }
}

export function readServerUrl(): string | null {
  const { serverUrl } = readStored();
  return typeof serverUrl === "string" ? normalizeServerUrl(serverUrl) : null;
}

export function saveServerUrl(serverUrl: string): void {
  writeStored({ serverUrl });
}

/** Padrão: ligado. Só vale no Windows (ver main.ts). */
export function readAvoidCaptureBorder(): boolean {
  return readStored().avoidCaptureBorder !== false;
}

export function saveAvoidCaptureBorder(value: boolean): void {
  writeStored({ avoidCaptureBorder: value });
}

/**
 * Servidor "de fábrica": quem monta o instalador pode preencher `siriusDefaultServer`
 * em desktop/package.json para os amigos não precisarem digitar o endereço.
 */
export function readDefaultServerUrl(): string | null {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8")) as {
      siriusDefaultServer?: unknown;
    };
    return typeof pkg.siriusDefaultServer === "string" ? normalizeServerUrl(pkg.siriusDefaultServer) : null;
  } catch {
    return null;
  }
}
