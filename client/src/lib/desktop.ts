/**
 * Ponte com o app desktop (Electron). No navegador comum `window.siriusDesktop` não existe,
 * então tudo aqui devolve "não estou no desktop" e o app web segue exatamente como antes.
 * O lado de lá fica em `desktop/src/preload.ts` e `desktop/src/capture.ts`.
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
