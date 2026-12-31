import { registerPushSubscription, removePushSubscription } from "../api";
import { getAndroidBridge } from "../android";
import { isDesktopApp } from "../desktop";

// Aviso com o app fechado (Web Push): o navegador cria uma inscrição, o servidor guarda e cifra cada aviso para ela.
// Funciona no navegador do computador/celular e no app instalado (PWA). No app de computador (Electron e Tauri; o Tauri tem aviso nativo, veja ChatProvider) e no app Android
// (WebView) não existe Web Push: lá o aviso é só com o app aberto.

export type PushSupport = "ok" | "unsupported" | "in-app";

export function pushSupport(): PushSupport {
  if (isDesktopApp() || getAndroidBridge() !== null) return "in-app";
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || typeof window === "undefined") return "unsupported";
  if (!("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return "ok";
}

export type PushState = "unsupported" | "in-app" | "denied" | "off" | "on";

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
  if (support !== "ok") return support === "in-app" ? "in-app" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Pede permissão, cria a inscrição e entrega ao servidor. Lança Error com a mensagem para a pessoa. */
export async function enablePush(publicKey: string): Promise<void> {
  if (pushSupport() !== "ok") throw new Error("Este aparelho não aceita aviso com o app fechado.");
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
  const reg = await registration();
  const sub = reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return;
  try {
    await removePushSubscription(sub.endpoint);
  } finally {
    await sub.unsubscribe().catch(() => false);
  }
}
