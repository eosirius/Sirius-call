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
  // Aviso com o app fechado (FCM). Opcionais: um .apk antigo não tem estes métodos.
  /** O app foi gerado com o Firebase (google-services.json)? */
  pushSupported?: () => boolean;
  /** Pede a permissão de avisos do Android e o token do aparelho; a resposta vem pelo evento `ANDROID_PUSH_EVENT`. */
  requestPushToken?: () => void;
  /** Apaga o token do aparelho no Firebase (ao desligar o aviso). */
  deletePushToken?: () => void;
  /** O Android deixa o app mostrar avisos agora? */
  notificationsAllowed?: () => boolean;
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

/** Evento com o token do FCM (ou um erro) depois de `requestPushToken()`, e também quando o Firebase renova o token. */
export const ANDROID_PUSH_EVENT = "sirius-android-push-token";

export interface AndroidPushEventDetail {
  token?: string;
  error?: string;
}

/** Evento que o app dispara ao tocar num aviso com o app já aberto: abrir este canal. */
export const ANDROID_OPEN_CHANNEL_EVENT = "sirius-android-open-channel";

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

/** O app Android tem aviso com o app fechado (APK novo, gerado com o Firebase)? */
export function androidPushSupported(): boolean {
  const bridge = getAndroidBridge();
  try {
    return bridge !== null && typeof bridge.requestPushToken === "function" && bridge.pushSupported?.() === true;
  } catch {
    return false;
  }
}
