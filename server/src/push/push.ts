import { friendIdsOf, presenceOf } from "../friends/friends.js";
import { groupOfChannel } from "../groups/nicknames.js";
import { levelFor, prefsOf, shouldNotify } from "../notify/prefs.js";
import { isQuietAt } from "../notify/quiet.js";
import type { DbStore } from "../storage/database.js";
import type { PushSubscriptionRecord } from "../storage/types.js";
import { dropNativeTokens, sendNative, type UnifiedPayload } from "./native.js";
import type { NativePushRecord } from "../storage/types.js";
import { isAllowedEndpoint, fromB64u, sendPush, vapidProblem, type PushOutcome, type PushTarget, type VapidKeys } from "./webpush.js";

/** Só o que a notificação precisa saber de uma mensagem (ChatMessageView tem mais coisa). */
export interface PushableMessage {
  channelId: string;
  authorId: string;
  authorName: string;
  body: string;
  sticker?: string | null;
  attachment?: { kind: string } | null;
  mentions: { id: string }[];
  /** Resposta dentro de um tópico: id da mensagem de origem. */
  threadId?: number | null;
}

export interface PushDeps {
  db: DbStore;
  /** Sem chaves VAPID o Web Push fica de fora, mas FCM/APNs seguem (cada caminho é opcional). */
  keys: VapidKeys | null;
  /** A pessoa está com o app aberto agora? (Ela já vê a mensagem ao vivo: sem aviso.) */
  isOnline: (subjectId: string) => boolean;
  send?: (target: PushTarget, payload: unknown, keys: VapidKeys) => Promise<PushOutcome>;
  /** App nativo (FCM/APNs). Padrão: `sendNative` de push/native.ts. */
  sendNative?: (device: NativePushRecord, payload: UnifiedPayload) => Promise<PushOutcome>;
  /** Relógio (testes). Padrão: `Date.now`. */
  now?: () => number;
}

export const MAX_SUBSCRIPTIONS = 5;

let configured: VapidKeys | null = null;

/** Liga o Web Push com as chaves do servidor (uma vez, ao iniciar). Devolve o problema das chaves, ou null. */
export function configurePush(keys: VapidKeys | null): string | null {
  if (!keys) {
    configured = null;
    return null;
  }
  const problem = vapidProblem(keys);
  if (problem) return problem;
  configured = keys;
  return null;
}

export const pushKeys = (): VapidKeys | null => configured;
export const pushPublicKey = (): string | null => configured?.publicKey ?? null;

function preview(message: PushableMessage): string {
  const text = message.body.replace(/\s+/g, " ").trim();
  if (text) return text.length > 110 ? `${text.slice(0, 109)}…` : text;
  if (message.sticker) return "mandou uma figurinha";
  if (message.attachment) return message.attachment.kind === "video" ? "mandou um vídeo" : "mandou uma foto";
  return "mandou uma mensagem";
}

/**
 * Avisa, com o app fechado, quem deve ser avisado de uma mensagem nova: membros do canal (ou o amigo da conversa direta)
 * que NÃO estão com o app aberto, têm um aparelho inscrito e cujo nível de aviso deixa (todas / só menções). Nunca lança.
 * Devolve quantos avisos saíram (para testes).
 */
export async function pushNewMessage(deps: PushDeps, message: PushableMessage, recipients: readonly string[]): Promise<number> {
  try {
    const { db } = deps;
    const group = groupOfChannel(db, message.channelId);
    const direct = !group;
    const channel = group?.channels.find((c) => c.id === message.channelId);
    const title = group ? `# ${channel?.name ?? "canal"} · ${group.name}` : message.authorName;
    const body = group ? `${message.authorName}: ${preview(message)}` : preview(message);
    const send = deps.send ?? ((target, payload, keys) => sendPush(target, payload, { keys }));
    const sendToApp = deps.sendNative ?? sendNative;
    let sent = 0;

    for (const id of new Set(recipients)) {
      if (id === message.authorId || deps.isOnline(id)) continue;
      const user = db.get().users.find((u) => u.id === id);
      if (!user || ((user.pushSubs?.length ?? 0) === 0 && (user.nativePush?.length ?? 0) === 0)) continue;
      // Não perturbar: nenhum aviso, nem de menção (como no Discord).
      if (presenceOf(db, id) === "dnd") continue;
      // Horário silencioso (a faixa que a pessoa escolheu): também nenhum aviso.
      if (isQuietAt(prefsOf(user).quiet, (deps.now ?? Date.now)())) continue;
      // Conversa direta: só entre amigos (uma solicitação de mensagem de desconhecido não acorda o celular de ninguém).
      if (direct && !friendIdsOf(db, message.authorId).includes(id)) continue;
      const level = levelFor(prefsOf(user), { channelId: message.channelId, groupId: group?.id ?? null });
      if (!shouldNotify(level, message.mentions.some((m) => m.id === id))) continue;

      // Mesmo conteúdo para todos os caminhos (Web Push, FCM, APNs). `threadId` só existe em resposta de tópico.
      const payload: UnifiedPayload = { title, body, tag: message.channelId, channelId: message.channelId, ...(message.threadId ? { threadId: String(message.threadId) } : {}) };
      sent += await pushPayloadToUser({ ...deps, send, sendNative: sendToApp }, id, payload);
    }
    return sent;
  } catch (err) {
    console.error("Web Push: falha ao avisar:", err instanceof Error ? err.message : err);
    return 0;
  }
}

/**
 * Entrega um aviso pronto a todos os aparelhos de uma pessoa (navegadores por Web Push, apps por FCM/APNs) e apaga as inscrições
 * mortas. Não decide SE deve avisar (nível de aviso, Não perturbar, app aberto): quem chama decide. Devolve quantos avisos saíram.
 */
export async function pushPayloadToUser(deps: PushDeps, userId: string, payload: UnifiedPayload): Promise<number> {
  const { db } = deps;
  const user = db.get().users.find((u) => u.id === userId);
  if (!user) return 0;
  const send = deps.send ?? ((target, data, keys) => sendPush(target, data, { keys }));
  const sendToApp = deps.sendNative ?? sendNative;
  let sent = 0;
  const dead: string[] = [];
  for (const sub of [...(user.pushSubs ?? [])]) {
    if (!deps.keys) break;
    const outcome = await send(sub, payload, deps.keys);
    if (outcome === "ok") sent++;
    else if (outcome === "gone") dead.push(sub.endpoint);
  }
  if (dead.length > 0) await removeSubscriptions(db, userId, dead);
  for (const kind of ["fcm", "apns"] as const) {
    const deadTokens: string[] = [];
    for (const device of [...(user.nativePush ?? [])].filter((d) => d.kind === kind)) {
      const outcome = await sendToApp(device, payload);
      if (outcome === "ok") sent++;
      else if (outcome === "gone") deadTokens.push(device.token);
    }
    if (deadTokens.length > 0) await dropNativeTokens(db, userId, kind, deadTokens);
  }
  return sent;
}

async function removeSubscriptions(db: DbStore, userId: string, endpoints: string[]): Promise<void> {
  const user = db.get().users.find((u) => u.id === userId);
  if (!user?.pushSubs) return;
  await db.update(() => {
    user.pushSubs = (user.pushSubs ?? []).filter((s) => !endpoints.includes(s.endpoint));
  });
}

export interface SubscriptionInput {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
}

/** Guarda (ou renova) a inscrição de um aparelho. Devolve a mensagem do problema, ou null. */
export async function addSubscription(db: DbStore, userId: string, input: SubscriptionInput, userAgent: string | undefined, now: number): Promise<string | null> {
  const user = db.get().users.find((u) => u.id === userId);
  if (!user) return "Conta não encontrada.";
  const { endpoint } = input;
  const p256dh = input.keys?.p256dh;
  const auth = input.keys?.auth;
  if (typeof endpoint !== "string" || endpoint.length > 600 || !isAllowedEndpoint(endpoint)) return "Este aparelho usa um serviço de aviso que não é aceito.";
  if (typeof p256dh !== "string" || typeof auth !== "string" || fromB64u(p256dh).length !== 65 || fromB64u(auth).length !== 16) return "Inscrição inválida.";
  const record: PushSubscriptionRecord = { endpoint, p256dh, auth, createdAt: now, ...(userAgent ? { userAgent: userAgent.slice(0, 300) } : {}) };
  await db.update((data) => {
    // O mesmo endereço só pode pertencer a uma conta (quem trocou de conta no aparelho passa a receber na nova).
    for (const other of data.users) {
      if (other.pushSubs?.some((s) => s.endpoint === endpoint)) other.pushSubs = other.pushSubs.filter((s) => s.endpoint !== endpoint);
    }
    const list = [...(user.pushSubs ?? []), record];
    user.pushSubs = list.slice(-MAX_SUBSCRIPTIONS);
  });
  return null;
}

export async function dropSubscription(db: DbStore, userId: string, endpoint: unknown): Promise<void> {
  if (typeof endpoint !== "string") return;
  await removeSubscriptions(db, userId, [endpoint]);
}
