import type { ChatMessageView } from "../chat/chat.js";
import { getChatHub } from "../chat/hub.js";
import { getDb } from "../storage/database.js";
import { nativeAvailable } from "./native.js";
import { pushKeys, pushNewMessage } from "./push.js";

/** Entrega uma mensagem nova: ao vivo (SSE) para quem está com o app aberto e, com o app fechado, por Web Push, FCM ou APNs (o que estiver ligado). */
export function announceNewMessage(message: ChatMessageView, recipients: readonly string[]): void {
  const hub = getChatHub();
  hub.publish(recipients, "message", { message });
  const keys = pushKeys();
  if (!keys && !nativeAvailable()) return;
  void pushNewMessage({ db: getDb(), keys, isOnline: (id) => hub.count(id) > 0 }, message, recipients);
}
