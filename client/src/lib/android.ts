/**
 * Ponte com o app Android (o `.apk` nativo do Sirius-call). No navegador comum `window.SiriusAndroid` não existe, então tudo
 * aqui devolve "não estou no app Android" e o site segue exatamente como antes. O lado de lá fica em `android/`.
 *
 * Por que existe: o navegador do Android não sabe capturar a tela. O app nativo captura (MediaProjection) e publica a tela na
 * mesma chamada por uma conexão própria, com um token pedido por `fetchScreenToken`. O site só liga e desliga e mostra o estado.
 */

export type AndroidScreenState = "idle" | "starting" | "sharing";

export interface SiriusAndroidBridge {
  /** Versão do app instalado (texto). */
  appVersion: () => string;
  /** "idle", "starting" ou "sharing". */
  screenShareState: () => string;
  /** Pede a permissão do Android e começa a transmitir a tela para a sala do token. */
  startScreenShare: (url: string, token: string) => void;
  /** Para a transmissão (não faz nada se não estiver transmitindo). */
  stopScreenShare: () => void;
}

declare global {
  interface Window {
    SiriusAndroid?: SiriusAndroidBridge;
  }
}

/** Evento que o app dispara na janela quando o estado da transmissão muda. */
export const ANDROID_SCREEN_EVENT = "sirius-android-screen";

export interface AndroidScreenEventDetail {
  state: AndroidScreenState | "denied" | "error";
  /** Texto do erro, quando `state` é "error". */
  message?: string;
}

/** A ponte, ou null fora do app Android. */
export function getAndroidBridge(): SiriusAndroidBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = window.SiriusAndroid;
  return bridge && typeof bridge.startScreenShare === "function" ? bridge : null;
}

export function readAndroidScreenState(): AndroidScreenState {
  const value = getAndroidBridge()?.screenShareState();
  return value === "starting" || value === "sharing" ? value : "idle";
}
