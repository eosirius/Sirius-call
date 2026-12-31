import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { DbStore } from "../storage/database.js";
import type { ChannelRecord, GroupRecord, WebhookRecord } from "../storage/types.js";
import { pushAudit } from "./audit.js";
import { authorizedGroup } from "./groups.js";
import { fail, ok, type GroupResult } from "./result.js";

// Webhooks de entrada (veja WebhookRecord em storage/types.ts). Só o Comandante gerencia ("group.edit": não criamos
// permissão nova). O token só aparece ao criar ou gerar de novo; no banco fica o hash.

export const WEBHOOK_LIMITS = { perChannel: 10, perGroup: 25, nameMax: 32, touchEveryMs: 10 * 60_000 } as const;
export const WEBHOOK_AUTHOR_PREFIX = "wh_";

const ID_PATTERN = /^[a-f0-9]{16}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

/** Como o app vê um webhook (nunca o hash nem o token). */
export interface WebhookView {
  id: string;
  channelId: string;
  name: string;
  createdAt: number;
  createdBy: string;
  lastUsedAt: number | null;
}

export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");
export const webhookAuthorId = (webhookId: string): string => `${WEBHOOK_AUTHOR_PREFIX}${webhookId}`;
export const isWebhookAuthor = (authorId: string): boolean => authorId.startsWith(WEBHOOK_AUTHOR_PREFIX);

/** Nome do webhook / do autor da mensagem: 1 a 32 caracteres, sem controle, sem @ (não finge ser menção). */
export function cleanWebhookName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.replace(CONTROL_CHARS, " ").replace(/@/g, "").replace(/\s+/g, " ").trim();
  if (text.length === 0 || text.length > WEBHOOK_LIMITS.nameMax) return null;
  return text;
}

const viewOf = (w: WebhookRecord): WebhookView => ({ id: w.id, channelId: w.channelId, name: w.name, createdAt: w.createdAt, createdBy: w.createdBy, lastUsedAt: w.lastUsedAt ?? null });
const newToken = (): string => randomBytes(32).toString("base64url");

export async function createWebhook(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  rawName: unknown,
  now: number = Date.now()
): Promise<GroupResult<{ webhook: WebhookView; token: string }>> {
  const name = cleanWebhookName(rawName);
  if (!name) return fail("bad-input");
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "group.edit");
    if (!found.ok) return found;
    const { group } = found.value;
    const channel = group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    const list = (group.webhooks ??= []);
    if (list.length >= WEBHOOK_LIMITS.perGroup || list.filter((w) => w.channelId === channelId).length >= WEBHOOK_LIMITS.perChannel) return fail("webhook-limit");
    const token = newToken();
    const record: WebhookRecord = { id: randomBytes(8).toString("hex"), channelId, name, tokenHash: hashToken(token), createdBy: actorId, createdAt: now };
    list.push(record);
    pushAudit(data, group, { at: now, action: "webhook.create", actorId, detail: `${name} em ${channel.name}` });
    return ok({ webhook: viewOf(record), token });
  });
}

export function listWebhooks(db: DbStore, actorId: string, groupId: string): GroupResult<WebhookView[]> {
  const found = authorizedGroup(db.get().groups, actorId, groupId, "group.edit");
  if (!found.ok) return found;
  return ok((found.value.group.webhooks ?? []).map(viewOf));
}

export async function deleteWebhook(db: DbStore, actorId: string, groupId: string, webhookId: string, now: number = Date.now()): Promise<GroupResult<null>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "group.edit");
    if (!found.ok) return found;
    const { group } = found.value;
    const hook = (group.webhooks ?? []).find((w) => w.id === webhookId);
    if (!hook) return fail("not-found");
    group.webhooks = (group.webhooks ?? []).filter((w) => w.id !== webhookId);
    pushAudit(data, group, { at: now, action: "webhook.delete", actorId, detail: hook.name });
    return ok(null);
  });
}

/** Gera um token novo (o antigo para de valer na hora). */
export async function regenerateWebhook(
  db: DbStore,
  actorId: string,
  groupId: string,
  webhookId: string,
  now: number = Date.now()
): Promise<GroupResult<{ webhook: WebhookView; token: string }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "group.edit");
    if (!found.ok) return found;
    const { group } = found.value;
    const hook = (group.webhooks ?? []).find((w) => w.id === webhookId);
    if (!hook) return fail("not-found");
    const token = newToken();
    hook.tokenHash = hashToken(token);
    pushAudit(data, group, { at: now, action: "webhook.regenerate", actorId, detail: hook.name });
    return ok({ webhook: viewOf(hook), token });
  });
}

export interface FoundWebhook {
  group: GroupRecord;
  channel: ChannelRecord;
  webhook: WebhookRecord;
}

/**
 * Procura o webhook de um endereço público. Formato errado, id inexistente e token errado dão a MESMA resposta (null) e a
 * conferência do token é em tempo constante, para ninguém descobrir ids por tentativa.
 */
export function findWebhook(db: DbStore, id: unknown, token: unknown): FoundWebhook | null {
  const idOk = typeof id === "string" && ID_PATTERN.test(id);
  const tokenOk = typeof token === "string" && TOKEN_PATTERN.test(token);
  const given = Buffer.from(hashToken(tokenOk ? token : ""), "hex");
  let result: FoundWebhook | null = null;
  for (const group of db.get().groups) {
    const webhook = idOk ? (group.webhooks ?? []).find((w) => w.id === id) : undefined;
    if (!webhook) continue;
    const stored = Buffer.from(webhook.tokenHash, "hex");
    const channel = group.channels.find((c) => c.id === webhook.channelId);
    if (stored.length === given.length && timingSafeEqual(stored, given) && tokenOk && channel) result = { group, channel, webhook };
  }
  return result;
}

/** Marca o uso (no máximo a cada 10 min por webhook). */
export async function touchWebhook(db: DbStore, groupId: string, webhookId: string, now: number = Date.now()): Promise<void> {
  const current = db.get().groups.find((g) => g.id === groupId)?.webhooks?.find((w) => w.id === webhookId);
  if (!current || now - (current.lastUsedAt ?? 0) < WEBHOOK_LIMITS.touchEveryMs) return;
  await db.update((data) => {
    const hook = data.groups.find((g) => g.id === groupId)?.webhooks?.find((w) => w.id === webhookId);
    if (hook) hook.lastUsedAt = now;
  });
}
