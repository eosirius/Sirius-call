import { viewerIds } from "../groups/channelAccess.js";
import { isWebhookAuthor, webhookAuthorId, cleanWebhookName, type FoundWebhook } from "../groups/webhooks.js";
import type { DbStore } from "../storage/database.js";
import { CHAT_LIMITS, normalizeBody, toMessageView, type ChatMessageView, type ChatResult } from "./chat.js";
import type { MessageStore } from "./store.js";

export { isWebhookAuthor };

/** O nome que aparece na mensagem: sempre termina em "[bot]" para ninguém se passar por uma pessoa do grupo. */
export function webhookDisplayName(webhookName: string, username: unknown): string {
  const custom = username === undefined || username === null ? null : cleanWebhookName(username);
  return `${custom ?? webhookName} [bot]`;
}

/**
 * Posta o texto de um webhook no canal dele. Sem comandos de barra, sem figurinha, sem anexo, sem tópico e sem resposta:
 * só texto. O autor é `wh_<id>` (não é conta, não tem cargo: não consegue @todos nem @cargo, e qualquer moderador apaga).
 */
export async function postWebhookMessage(
  db: DbStore,
  store: MessageStore,
  found: FoundWebhook,
  rawContent: unknown,
  username: unknown,
  now: number = Date.now()
): Promise<ChatResult<{ message: ChatMessageView; recipients: string[] }>> {
  const body = normalizeBody(rawContent);
  if (!body.ok) return body;
  const stored = await store.add(
    {
      channelId: found.channel.id,
      authorId: webhookAuthorId(found.webhook.id),
      authorName: webhookDisplayName(found.webhook.name, username),
      body: body.value,
      attachment: null,
      sticker: null,
      replyTo: null,
      threadId: null,
      createdAt: now,
    },
    CHAT_LIMITS.keepPerChannel
  );
  return { ok: true, value: { message: toMessageView(db, stored), recipients: viewerIds(found.group, found.channel) } };
}
