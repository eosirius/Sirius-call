import { accessFor, type ChatMessageView } from "../chat/chat.js";
import { getChatHub } from "../chat/hub.js";
import type { ReminderView } from "../chat/reminders.js";
import type { ReminderRecord } from "../storage/types.js";
import { getDb } from "../storage/database.js";
import { nativeAvailable } from "./native.js";
import { pushKeys, pushNewMessage, pushPayloadToUser } from "./push.js";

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
