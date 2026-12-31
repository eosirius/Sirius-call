/**
 * Ponte com o app desktop. Existem dois: o Electron (`window.siriusDesktop`, lado de lá em `desktop/src/preload.ts`
 * e `desktop/src/capture.ts`) e o Tauri (`window.__TAURI__`, lado de lá em `tauri/src/`). No navegador comum nenhum dos
 * dois existe, então tudo aqui devolve "não estou no desktop" e o app web segue exatamente como antes.
 *
 * `getDesktopBridge()` é só o Electron (tem o seletor de telas próprio). `getTauriBridge()` é só o Tauri.
 * Para saber se estamos "dentro de um app de computador", qualquer um, use `isDesktopApp()`.
 */

/** Uma tela ou janela que dá para compartilhar. As imagens vêm como data URL. */
export interface ScreenSourceInfo {
  id: string;
  name: string;
  kind: "screen" | "window";
  thumbnail: string;
  appIcon: string | null;
}

export interface DesktopInfo {
  platform: string;
  /** O sistema consegue capturar o áudio de tudo o que toca no computador. */
  systemAudio: boolean;
}

export interface ScreenSelection {
  id: string;
  /** Incluir o áudio do sistema na transmissão. */
  audio: boolean;
}

export interface SiriusDesktopBridge {
  isDesktop: true;
  platform: string;
  getInfo: () => Promise<DesktopInfo | null>;
  listScreenSources: () => Promise<ScreenSourceInfo[]>;
  /** Avisa o app qual fonte será capturada no próximo `getDisplayMedia` (ou null para desistir). */
  chooseScreenSource: (selection: ScreenSelection | null) => Promise<boolean>;
}

declare global {
  interface Window {
    siriusDesktop?: SiriusDesktopBridge;
  }
}

/** A ponte do app desktop, ou null quando estamos num navegador comum. */
export function getDesktopBridge(): SiriusDesktopBridge | null {
  if (typeof window === "undefined") return null;
  return window.siriusDesktop?.isDesktop === true ? window.siriusDesktop : null;
}

// ---- Tauri ------------------------------------------------------------------------------------------

/** O que o Tauri injeta na página (`withGlobalTauri`): só o que usamos. Sem pacote npm: nada novo no client. */
interface TauriGlobal {
  core: {
    invoke: <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
    Channel: new () => { onmessage: (message: unknown) => void };
  };
  event: {
    listen: <T>(event: string, handler: (event: { payload: T }) => void) => Promise<() => void>;
  };
}

declare global {
  interface Window {
    __TAURI__?: TauriGlobal;
  }
}

export interface TauriInfo {
  runtime: "tauri";
  platform: string;
  version: string;
  /** O app captura o áudio do sistema por conta própria (hoje só no Windows, experimental). */
  systemAudio: boolean;
}

export type UpdateStatus = { state: "unavailable" | "none" | "available" | "error"; version: string | null; error: string | null };

export type TauriEvent = "sirius-deep-link" | "sirius-tray-presence" | "sirius-new-call" | "sirius-open-channel";

export interface TauriBridge {
  runtime: "tauri";
  info: () => Promise<TauriInfo>;
  /** Aviso nativo do sistema. Falhas são ignoradas: o aviso é um extra. */
  notify: (title: string, body: string, channelId: string | null) => Promise<void>;
  setTrayPresence: (presence: "online" | "invisible") => Promise<void>;
  /** O link `sirius-call://...` que abriu (ou focou) o app, uma única vez. Formato "join/<id>", "stage/<id>" ou "call/<id>". */
  takeDeepLink: () => Promise<string | null>;
  getAutostart: () => Promise<boolean>;
  setAutostart: (enabled: boolean) => Promise<boolean>;
  checkUpdates: () => Promise<UpdateStatus>;
  installUpdate: () => Promise<void>;
  /** Escuta um evento do app. Devolve a função que para de escutar. */
  on: <T = unknown>(event: TauriEvent, handler: (payload: T) => void) => Promise<() => void>;
  startLoopback: (onChunk: (pcm: Float32Array) => void) => Promise<{ sampleRate: number; channels: number }>;
  stopLoopback: () => Promise<void>;
}

/** A ponte do app Tauri, ou null fora dele (navegador, Electron, Android). */
export function getTauriBridge(): TauriBridge | null {
  if (typeof window === "undefined") return null;
  const tauri = window.__TAURI__;
  if (!tauri?.core?.invoke || !tauri.event?.listen) return null;
  const { invoke } = tauri.core;
  return {
    runtime: "tauri",
    info: () => invoke<TauriInfo>("get_desktop_bridge"),
    notify: (title, body, channelId) => invoke<void>("show_notification", { title, body, channelId }).catch(() => undefined),
    setTrayPresence: (presence) => invoke<void>("set_tray_presence", { presence }).catch(() => undefined),
    takeDeepLink: () => invoke<string | null>("take_pending_deep_link").catch(() => null),
    getAutostart: () => invoke<boolean>("get_autostart").catch(() => false),
    setAutostart: (enabled) => invoke<boolean>("set_autostart", { enabled }),
    checkUpdates: () => invoke<UpdateStatus>("check_updates"),
    installUpdate: () => invoke<void>("install_update"),
    on: (event, handler) => tauri.event.listen(event, (e) => handler(e.payload as never)),
    startLoopback: async (onChunk) => {
      const channel = new tauri.core.Channel();
      channel.onmessage = (message) => {
        // O Tauri entrega o binário como ArrayBuffer (ou, em versões antigas, como lista de bytes).
        const bytes = message instanceof ArrayBuffer ? new Uint8Array(message) : new Uint8Array(message as ArrayLike<number>);
        const aligned = bytes.byteOffset % 4 === 0 ? bytes : bytes.slice();
        onChunk(new Float32Array(aligned.buffer, aligned.byteOffset, Math.floor(aligned.byteLength / 4)));
      };
      return invoke<{ sampleRate: number; channels: number }>("start_screen_share_loopback", { onData: channel });
    },
    stopLoopback: () => invoke<void>("stop_screen_share_loopback").catch(() => undefined),
  };
}

/** Estamos dentro de um app de computador (Electron ou Tauri)? */
export function isDesktopApp(): boolean {
  return getDesktopBridge() !== null || getTauriBridge() !== null;
}
