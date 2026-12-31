import { accessFor, type ChatMessageView } from "../chat/chat.js";
import { getChatHub } from "../chat/hub.js";
import type { ReminderView } from "../chat/reminders.js";
import type { ReminderRecord } from "../storage/types.js";
import { getDb } from "../storage/database.js";
import type { PingTarget } from "../calls/ping.js";
import { presenceOf } from "../friends/friends.js";
import { levelFor, prefsOf } from "../notify/prefs.js";
import { isQuietAt } from "../notify/quiet.js";
import { nativeAvailable } from "./native.js";
import { pushKeys, pushNewMessage, pushPayloadToUser, type PushDeps } from "./push.js";

/** Entrega uma mensagem nova: ao vivo (SSE) para quem está com o app aberto e, com o app fechado, por Web Push, FCM ou APNs (o que estiver ligado). */
export function announceNewMessage(message: ChatMessageView, recipients: readonly string[]): void {
  const hub = getChatHub();
  hub.publish(recipients, "message", { message });
  const keys = pushKeys();
  if (!keys && !nativeAvailable()) return;
  void pushNewMessage({ db: getDb(), keys, isOnline: (id) => hub.count(id) > 0 }, message, recipients);
}

/**
 * Entrega um lembrete que venceu: ao vivo (evento SSE "reminder") se a pessoa está com o app aberto; senão, por push nos aparelhos dela.
 * Devolve false se ninguém recebeu (o vigia tenta de novo depois). Lembrete foi pedido pela própria pessoa, então não segue
 * o nível de aviso do canal nem o Não perturbar (que é para o que OUTROS mandam).
 */
export async function announceReminder(record: ReminderRecord, view: ReminderView): Promise<boolean> {
  const hub = getChatHub();
  if (hub.count(record.userId) > 0 && hub.publish([record.userId], "reminder", { reminder: view }) > 0) return true;
  const keys = pushKeys();
  if (!keys && !nativeAvailable()) return false;
  const db = getDb();
  // O toque no aviso abre o canal onde o lembrete foi criado (se a pessoa ainda tem acesso a ele).
  const channelId = accessFor(db, record.userId, record.channelId) ? record.channelId : "";
  const sent = await pushPayloadToUser({ db, keys, isOnline: () => false }, record.userId, {
    title: view.kind === "event" ? "📅 Evento" : "⏰ Lembrete",
    body: view.late && view.kind !== "event" ? `${view.text} (atrasado)` : view.text,
    tag: `reminder:${record.id}`,
    channelId,
  });
  return sent > 0;
}

/** Como o chamado chegou: `live` = o app dela está aberto e recebeu agora; `push` = aviso com o app fechado; `none` = não saiu (offline sem aviso, Não perturbar, silenciada ou bloqueio). */
export type PingDelivery = "live" | "push" | "none";

/**
 * Entrega um "chamar para a chamada". Com o app aberto vai ao vivo (evento SSE "call-ping": o app decide se toca som, o
 * Não perturbar silencia lá). Com o app fechado vai por push, mas só se a pessoa aceitaria um aviso desta constelação:
 * sem Não perturbar, sem Horário silencioso e sem o canal/constelação em "Nada". Bloqueio nunca entrega (e quem chamou não sabe).
 * `overrides` serve aos testes (relógio e envio de mentira).
 */
export async function announceCallPing(ping: PingTarget, overrides: Partial<Pick<PushDeps, "send" | "sendNative" | "now">> = {}): Promise<PingDelivery> {
  if (ping.silenced) return "none";
  const hub = getChatHub();
  const payload = { groupId: ping.groupId, groupName: ping.groupName, channelId: ping.channelId, channelName: ping.channelName, fromId: ping.fromId, fromName: ping.fromName, at: (overrides.now ?? Date.now)() };
  if (hub.count(ping.targetId) > 0 && hub.publish([ping.targetId], "call-ping", payload) > 0) return "live";
  const keys = pushKeys();
  if (!keys && !nativeAvailable() && !overrides.send && !overrides.sendNative) return "none";
  const db = getDb();
  const user = db.get().users.find((u) => u.id === ping.targetId);
  if (!user) return "none"; // convidado: só recebe ao vivo
  if (presenceOf(db, ping.targetId) === "dnd") return "none";
  if (isQuietAt(prefsOf(user).quiet, (overrides.now ?? Date.now)())) return "none";
  if (levelFor(prefsOf(user), { channelId: ping.channelId, groupId: ping.groupId }) === "none") return "none";
  const sent = await pushPayloadToUser({ db, keys, isOnline: () => false, ...overrides }, ping.targetId, {
    title: `📞 ${ping.fromName} te chamou`,
    body: `Entre em #${ping.channelName} · ${ping.groupName}`,
    tag: `ping:${ping.channelId}`,
    channelId: ping.channelId,
  });
  return sent > 0 ? "push" : "none";
}
