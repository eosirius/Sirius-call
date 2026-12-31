import { registerFcmToken, registerPushSubscription, removeFcmToken, removePushSubscription } from "../api";
import { ANDROID_PUSH_EVENT, androidPushSupported, getAndroidBridge, type AndroidPushEventDetail } from "../android";
import { isDesktopApp } from "../desktop";
import { needsIosInstall } from "../pwa/mode";

// Aviso com o app fechado. Dois caminhos, conforme o aparelho:
//  - "ok": Web Push. O navegador cria uma inscrição, o servidor guarda e cifra cada aviso para ela. Vale no navegador do
//    computador/celular e no app instalado (PWA, inclusive o iPhone 16.4+ com o site na Tela de Início). Quem entrega é o
//    serviço do próprio navegador (FCM no Chrome, APNs no Safari, Mozilla no Firefox).
//  - "native": o app Android nativo (WebView) com o Firebase. O app entrega o token do FCM e o servidor avisa por ele.
// No app de computador (Electron e Tauri; o Tauri tem aviso nativo, veja ChatProvider) e no app Android antigo (sem Firebase)
// o aviso é só com o app aberto.

export type PushSupport = "ok" | "native" | "unsupported" | "in-app";

/** Onde o token do FCM já registrado neste aparelho fica guardado (para saber se está ligado e trocar quando o Firebase renova). */
const NATIVE_TOKEN_KEY = "discord-lite:push-fcm-token";

function storedNativeToken(): string | null {
  try {
    return localStorage.getItem(NATIVE_TOKEN_KEY);
  } catch {
    return null;
  }
}

function storeNativeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(NATIVE_TOKEN_KEY, token);
    else localStorage.removeItem(NATIVE_TOKEN_KEY);
  } catch {
    // sem armazenamento: o aviso funciona, só não lembra o estado depois de fechar
  }
}

export function pushSupport(): PushSupport {
  if (androidPushSupported()) return "native";
  if (isDesktopApp() || getAndroidBridge() !== null) return "in-app";
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || typeof window === "undefined") return "unsupported";
  if (!("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ok";
}

export type PushState = "unsupported" | "in-app" | "denied" | "off" | "on";

/** No iPhone/iPad fora do app instalado o navegador não oferece Web Push: o caminho é adicionar o site à Tela de Início. */
export function pushNeedsIosInstall(): boolean {
  return needsIosInstall();
}

function applicationServerKey(publicKey: string): Uint8Array<ArrayBuffer> {
  const padded = publicKey.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(publicKey.length / 4) * 4, "=");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  try {
    // O worker é registrado em produção (lib/pwa/register.ts); aqui garantimos que está pronto (ou o registramos, no dev).
    const existing = await navigator.serviceWorker.getRegistration("/");
    return existing ?? (await navigator.serviceWorker.register("/sw.js"));
  } catch {
    return null;
  }
}

/** Este aparelho já está inscrito? */
export async function currentPushState(): Promise<PushState> {
  const support = pushSupport();
  if (support === "native") return storedNativeToken() ? "on" : "off";
  if (support !== "ok") return support === "in-app" ? "in-app" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Como o aviso deste aparelho chega: o texto da linha "Push ativo (...)" nas Configurações. */
export async function pushChannelLabel(): Promise<string> {
  if (pushSupport() === "native") return "FCM";
  try {
    const reg = await registration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    const host = sub ? new URL(sub.endpoint).hostname : "";
    if (host === "fcm.googleapis.com" || host.endsWith(".googleapis.com")) return "FCM";
    if (host.endsWith(".push.apple.com")) return "APNs";
    if (host.endsWith("mozilla.com")) return "Mozilla";
    if (host.endsWith(".notify.windows.com")) return "WNS";
  } catch {
    // sem inscrição legível: cai no nome genérico
  }
  return "Web Push";
}

/** Pede ao app Android o token do FCM (e a permissão de avisos) e espera a resposta. */
function requestNativeToken(): Promise<string> {
  const bridge = getAndroidBridge();
  if (!bridge?.requestPushToken) return Promise.reject(new Error("Este app Android não tem aviso com o app fechado. Instale a versão mais nova."));
  return new Promise<string>((resolve, reject) => {
    const done = (fn: () => void) => {
      window.removeEventListener(ANDROID_PUSH_EVENT, onEvent);
      window.clearTimeout(timer);
      fn();
    };
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<AndroidPushEventDetail>).detail;
      if (detail?.token) done(() => resolve(detail.token as string));
      else done(() => reject(new Error(detail?.error || "Não foi possível ativar o aviso neste aparelho.")));
    };
    // A pessoa pode demorar a responder ao pedido de permissão do Android.
    const timer = window.setTimeout(() => done(() => reject(new Error("O Android não respondeu ao pedido de aviso. Tente de novo."))), 60_000);
    window.addEventListener(ANDROID_PUSH_EVENT, onEvent);
    bridge.requestPushToken?.();
  });
}

async function enableNativePush(): Promise<void> {
  const token = await requestNativeToken();
  await registerFcmToken(token);
  storeNativeToken(token);
}

/**
 * Mantém o aviso do app Android em dia: o Firebase renova o token de vez em quando (evento) e o app pode ter sido reinstalado.
 * Só age se a pessoa já tinha ligado o aviso neste aparelho. Devolve a função que para de ouvir.
 */
export function watchNativePush(): () => void {
  if (typeof window === "undefined" || pushSupport() !== "native") return () => undefined;
  let alive = true;
  const swap = (token: string) => {
    const old = storedNativeToken();
    if (!old || old === token) return;
    void registerFcmToken(token)
      .then(() => {
        if (!alive) return;
        storeNativeToken(token);
        void removeFcmToken(old).catch(() => undefined);
      })
      .catch(() => undefined); // sem rede agora: tenta na próxima vez que o app abrir
  };
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<AndroidPushEventDetail>).detail;
    if (detail?.token) swap(detail.token);
  };
  window.addEventListener(ANDROID_PUSH_EVENT, onEvent);
  // Ao abrir o app, confere se o token ainda é o mesmo (sem pergunta nenhuma: só pede se o Android já deixa avisar).
  const bridge = getAndroidBridge();
  if (storedNativeToken() && bridge?.notificationsAllowed?.() !== false) bridge?.requestPushToken?.();
  return () => {
    alive = false;
    window.removeEventListener(ANDROID_PUSH_EVENT, onEvent);
  };
}

/** Pede permissão, cria a inscrição e entrega ao servidor. Lança Error com a mensagem para a pessoa. */
export async function enablePush(publicKey: string | null): Promise<void> {
  const support = pushSupport();
  if (support === "native") return enableNativePush();
  if (support !== "ok" || !publicKey) throw new Error("Este aparelho não aceita aviso com o app fechado.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("A permissão de avisos foi negada. Libere nas configurações do navegador para este site.");
  const reg = await registration();
  if (!reg) throw new Error("Não foi possível preparar o aviso neste navegador.");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationServerKey(publicKey) });
    } catch {
      throw new Error("O navegador não conseguiu criar a inscrição de avisos.");
    }
  }
  await registerPushSubscription(sub.toJSON());
}

/** Desliga o aviso neste aparelho (o servidor esquece a inscrição e o navegador a cancela). */
export async function disablePush(): Promise<void> {
  if (pushSupport() === "native") {
    const token = storedNativeToken();
    storeNativeToken(null);
    getAndroidBridge()?.deletePushToken?.();
    if (token) await removeFcmToken(token);
    return;
  }
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  try {
    await removePushSubscription(sub.endpoint);
  } finally {
    await sub.unsubscribe().catch(() => false);
  }
}
