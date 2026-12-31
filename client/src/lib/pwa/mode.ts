/**
 * Em que "modo" o Sirius-call está rodando. Tudo aqui lê só o navegador e nunca lança erro.
 *  - standalone: aberto como app instalado (PWA), sem a barra do navegador;
 *  - TWA: aberto por um app Android da Play Store que só embrulha o site (Trusted Web Activity). O Chrome avisa isso pelo
 *    `document.referrer` (`android-app://<pacote>`). O app nativo do projeto (WebView) NÃO é TWA: ele tem a ponte `SiriusAndroid`;
 *  - iOS: iPhone/iPad. O aviso com o app fechado só existe lá com o site adicionado à Tela de Início (iOS 16.4 ou mais novo).
 */

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (navigator as NavigatorWithStandalone).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
  } catch {
    return false;
  }
}

export function isTWA(): boolean {
  if (typeof document === "undefined") return false;
  try {
    return document.referrer.startsWith("android-app://");
  } catch {
    return false;
  }
}

/** iPhone e iPad (o iPadOS novo se apresenta como Mac, mas tem tela de toque). */
export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return true;
  return /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
}

/** iPhone/iPad no navegador (fora do app instalado): aqui o aviso com o app fechado não existe até adicionar à Tela de Início. */
export function needsIosInstall(): boolean {
  return isIos() && !isStandalone();
}
