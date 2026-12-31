/**
 * Quem consegue compartilhar a tela. Função pura (recebe o ambiente), para dar para testar sem navegador.
 *
 * Na prática: Chrome e Firefox no Android e qualquer navegador no iPhone/iPad não têm captura de tela. Alguns
 * até definem `getDisplayMedia`, mas ela sempre recusa na hora; por isso, no celular, uma recusa imediata
 * também vira o aviso de "não suportado" (veja `looksLikeInstantRefusal`).
 */

import { getAndroidBridge } from "../android";
import { getTauriBridge } from "../desktop";

export type DevicePlatform = "ios" | "android" | "other";

export interface SupportEnv {
  userAgent: string;
  maxTouchPoints: number;
  /** `navigator.mediaDevices.getDisplayMedia` existe. */
  hasGetDisplayMedia: boolean;
  /** Página em https (ou localhost). A captura de tela só funciona assim. */
  secureContext: boolean;
  /** Dentro do app Android do Sirius-call: ele captura a tela por conta própria (não usa `getDisplayMedia`). */
  androidApp?: boolean;
  /** Dentro do app desktop em Tauri: o navegador embutido (WebView2, WKWebView, WebKitGTK) é quem captura a tela. */
  tauriApp?: boolean;
}

export type ScreenShareSupport =
  | { supported: true; platform: DevicePlatform }
  | { supported: false; platform: DevicePlatform; message: string };

export function platformOf(env: Pick<SupportEnv, "userAgent" | "maxTouchPoints">): DevicePlatform {
  const ua = env.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  // iPadOS 13+ se apresenta como Mac, mas tem tela de toque.
  if (/Macintosh/i.test(ua) && env.maxTouchPoints > 1) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

const MESSAGES = {
  ios: "O iPhone e o iPad não permitem compartilhar a tela pelo navegador. Para transmitir, use o Sirius-call no computador.",
  android: "O navegador do Android não permite compartilhar a tela. Para transmitir, use o Sirius-call no computador.",
  insecure: "O compartilhamento de tela só funciona numa conexão segura (https).",
  tauri: "O navegador embutido do app desktop (Tauri) não consegue compartilhar a tela neste sistema. Use o app Electron ou o Chrome/Edge no computador.",
  other: "Este navegador não permite compartilhar a tela. Use o Chrome, o Edge ou o Firefox no computador, ou o app desktop.",
} as const;

/** O texto amigável de "não dá para transmitir daqui", conforme o aparelho. */
export function unsupportedMessage(platform: DevicePlatform, secureContext = true): string {
  if (!secureContext) return MESSAGES.insecure;
  return MESSAGES[platform];
}

export function screenShareSupport(env: SupportEnv): ScreenShareSupport {
  const platform = platformOf(env);
  // O app Android tem a captura dele (MediaProjection), independente do que o navegador sabe fazer.
  if (env.androidApp && platform === "android") return { supported: true, platform };
  if (!env.secureContext) return { supported: false, platform, message: MESSAGES.insecure };
  // iOS nunca tem captura de tela: não vale nem tentar (a função costuma nem existir).
  if (!env.hasGetDisplayMedia || platform === "ios") {
    const message = env.tauriApp && platform === "other" ? MESSAGES.tauri : MESSAGES[platform];
    return { supported: false, platform, message };
  }
  return { supported: true, platform };
}

/** O ambiente real do navegador. Fora do navegador (testes, SSR) devolve "sem suporte". */
export function readSupportEnv(): SupportEnv {
  if (typeof navigator === "undefined") {
    return { userAgent: "", maxTouchPoints: 0, hasGetDisplayMedia: false, secureContext: false };
  }
  return {
    userAgent: navigator.userAgent ?? "",
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    hasGetDisplayMedia: typeof navigator.mediaDevices?.getDisplayMedia === "function",
    secureContext: typeof window === "undefined" ? true : window.isSecureContext !== false,
    androidApp: getAndroidBridge() !== null,
    tauriApp: getTauriBridge() !== null,
  };
}

/** Tempo abaixo do qual uma recusa não pode ter sido uma pessoa fechando a janela de escolha. */
export const INSTANT_REFUSAL_MS = 400;

/**
 * Num celular, uma recusa (`NotAllowedError`/`NotSupportedError`) em menos de meio segundo não é a pessoa cancelando:
 * é o navegador dizendo que não sabe capturar a tela. Em computador, cancelar continua sendo silencioso.
 */
export function looksLikeInstantRefusal(platform: DevicePlatform, errorName: string, elapsedMs: number): boolean {
  if (platform === "other") return false;
  if (elapsedMs >= INSTANT_REFUSAL_MS) return false;
  return errorName === "NotAllowedError" || errorName === "NotSupportedError" || errorName === "TypeError";
}
