import type { NativePushRecord } from "../storage/types.js";
import type { DbStore } from "../storage/database.js";
import { ApnsSender, type ApnsConfig } from "./apns.js";
import { FcmSender, type FcmConfig } from "./fcm.js";
import type { PushOutcome } from "./webpush.js";

// Roteamento do aviso com o app fechado por tipo de aparelho:
//   - navegador / PWA (Chrome, Firefox, Safari do iPhone, Edge): Web Push (VAPID), push/webpush.ts, o endereço diz quem entrega;
//   - app Android nativo: FCM HTTP v1 (push/fcm.ts), com o token que o Firebase deu ao aparelho;
//   - app iOS nativo (ainda não existe): APNs (push/apns.ts).
// Tudo é opcional: sem as variáveis, aquele caminho simplesmente não existe e o resto segue igual.

/** O aviso, igual para todos os caminhos. `channelId`/`threadId` levam o toque para o lugar certo. */
export interface UnifiedPayload {
  title: string;
  body: string;
  tag: string;
  channelId: string;
  threadId?: string;
}

export const MAX_NATIVE_DEVICES = 5;

export type WebProvider = "fcm" | "apple" | "mozilla" | "windows" | "other";

/** Quem entrega um endereço de Web Push (só para registro e diagnóstico: a cifra e o VAPID são os mesmos). */
export function webProviderOf(endpoint: string): WebProvider {
  let host: string;
  try {
    host = new URL(endpoint).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (host === "fcm.googleapis.com") return "fcm";
  if (host === "web.push.apple.com" || host.endsWith(".push.apple.com")) return "apple";
  if (host === "push.services.mozilla.com" || host.endsWith(".push.services.mozilla.com")) return "mozilla";
  if (host.endsWith(".notify.windows.com")) return "windows";
  return "other";
}

export interface NativeSenders {
  fcm: FcmSender | null;
  apns: ApnsSender | null;
}

let senders: NativeSenders = { fcm: null, apns: null };

/** Liga FCM e APNs (uma vez, ao iniciar). Os testes passam senders falsos. */
export function configureNativePush(config: { fcm?: FcmConfig | null; apns?: ApnsConfig | null }, override?: Partial<NativeSenders>): void {
  senders = {
    fcm: override?.fcm !== undefined ? override.fcm : config.fcm ? new FcmSender(config.fcm) : null,
    apns: override?.apns !== undefined ? override.apns : config.apns ? new ApnsSender(config.apns) : null,
  };
}

export const nativeProviders = (): { fcm: boolean; apns: boolean } => ({ fcm: senders.fcm !== null, apns: senders.apns !== null });
export const nativeAvailable = (): boolean => senders.fcm !== null || senders.apns !== null;

// Um erro repetido (conta de serviço sem permissão, por exemplo) apareceria a cada mensagem: no máximo uma linha por tipo por minuto.
const lastLogged = new Map<string, number>();
export function logOncePerMinute(key: string, message: string, now: number = Date.now()): boolean {
  const last = lastLogged.get(key);
  if (last !== undefined && now - last < 60_000) return false;
  lastLogged.set(key, now);
  console.error(message);
  return true;
}

/** Envia ao app nativo. "gone" = token morto (apagar); "error" = falha passageira ou caminho não configurado. */
export async function sendNative(device: NativePushRecord, payload: UnifiedPayload): Promise<PushOutcome> {
  if (device.kind === "fcm") {
    if (!senders.fcm) return "error";
    const outcome = await senders.fcm.send(device.token, payload);
    if (outcome === "error") logOncePerMinute("fcm", "FCM: não foi possível entregar um aviso (confira FCM_SERVICE_ACCOUNT_JSON e a permissão da conta de serviço).");
    return outcome;
  }
  if (!senders.apns) return "error";
  const outcome = await senders.apns.send(device.token, payload);
  if (outcome === "error") logOncePerMinute("apns", "APNs: não foi possível entregar um aviso (confira as variáveis APNS_*).");
  return outcome;
}

/** Aceita só token de formato plausível; o servidor do FCM/APNs diz depois se ele existe de verdade. */
export function tokenProblem(kind: "fcm" | "apns", token: unknown): string | null {
  if (typeof token !== "string") return "Token inválido.";
  if (kind === "fcm") return /^[A-Za-z0-9_:.-]{20,400}$/.test(token) ? null : "Token inválido.";
  return /^[0-9a-fA-F]{32,200}$/.test(token) ? null : "Token inválido.";
}

/** Guarda (ou renova) o token de um app nativo. O mesmo token só pode pertencer a uma conta. Devolve o problema, ou null. */
export async function addNativeToken(db: DbStore, userId: string, kind: "fcm" | "apns", token: unknown, userAgent: string | undefined, now: number): Promise<string | null> {
  const user = db.get().users.find((u) => u.id === userId);
  if (!user) return "Conta não encontrada.";
  const problem = tokenProblem(kind, token);
  if (problem) return problem;
  const value = token as string;
  await db.update((data) => {
    for (const other of data.users) {
      if (other.nativePush?.some((d) => d.kind === kind && d.token === value)) {
        other.nativePush = other.nativePush.filter((d) => !(d.kind === kind && d.token === value));
      }
    }
    const record: NativePushRecord = { kind, token: value, createdAt: now, ...(userAgent ? { userAgent: userAgent.slice(0, 300) } : {}) };
    user.nativePush = [...(user.nativePush ?? []), record].slice(-MAX_NATIVE_DEVICES);
  });
  return null;
}

export async function dropNativeTokens(db: DbStore, userId: string, kind: "fcm" | "apns", tokens: readonly string[]): Promise<void> {
  const user = db.get().users.find((u) => u.id === userId);
  if (!user?.nativePush) return;
  await db.update(() => {
    user.nativePush = (user.nativePush ?? []).filter((d) => !(d.kind === kind && tokens.includes(d.token)));
  });
}
