// Mensagens salvas: uma lista PESSOAL (só a pessoa vê) de mensagens guardadas para ler depois. Só contas.
// O que fica gravado é só o endereço (canal + id + quando). O texto é lido na hora, então apagar, editar ou perder o acesso ao
// canal vale também aqui: a mensagem some da lista sem ninguém precisar limpar nada.
import type { DbStore } from "../storage/database.js";
import type { SavedMessageRecord } from "../storage/types.js";
import { accessFor, toMessageView, type ChatMessageView } from "./chat.js";
import { findChannelForMember } from "../groups/groups.js";
import { isDmChannel, parseDmChannel } from "../friends/dm.js";
import { displayNameOf } from "../groups/audit.js";
import type { MessageStore } from "./store.js";

export const SAVED_LIMIT = 100;

export type SavedError = "not-found" | "limit" | "account-only";
export type SavedResult<T> = { ok: true; value: T } | { ok: false; error: SavedError };

export interface SavedItem {
  savedAt: number;
  channelId: string;
  /** "# geral" (canal) ou "Conversa com Ana" (mensagem direta). */
  channelLabel: string;
  /** O nome da constelação, ou null em conversa direta. */
  groupName: string | null;
  message: ChatMessageView;
}

function userOf(db: DbStore, subjectId: string) {
  return db.get().users.find((u) => u.id === subjectId);
}

/** Salva (idempotente) uma mensagem que a pessoa pode ler. */
export async function saveMessage(db: DbStore, store: MessageStore, subjectId: string, channelId: string, messageId: number, now: number = Date.now()): Promise<SavedResult<{ count: number }>> {
  if (!userOf(db, subjectId)) return { ok: false, error: "account-only" };
  if (!accessFor(db, subjectId, channelId)) return { ok: false, error: "not-found" };
  const message = await store.get(channelId, messageId);
  if (!message) return { ok: false, error: "not-found" };
  return db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (!user) return { ok: false as const, error: "account-only" as const };
    const list = user.savedMessages ?? (user.savedMessages = []);
    if (list.some((s) => s.channelId === channelId && s.messageId === messageId)) return { ok: true as const, value: { count: list.length } };
    if (list.length >= SAVED_LIMIT) return { ok: false as const, error: "limit" as const };
    list.push({ channelId, messageId, savedAt: now });
    return { ok: true as const, value: { count: list.length } };
  });
}

/** Tira da lista (sem erro se não estava). */
export async function unsaveMessage(db: DbStore, subjectId: string, channelId: string, messageId: number): Promise<SavedResult<{ count: number }>> {
  if (!userOf(db, subjectId)) return { ok: false, error: "account-only" };
  return db.update((data) => {
    const user = data.users.find((u) => u.id === subjectId);
    if (!user) return { ok: false as const, error: "account-only" as const };
    const before = user.savedMessages ?? [];
    const next = before.filter((s) => !(s.channelId === channelId && s.messageId === messageId));
    if (next.length === 0) delete user.savedMessages;
    else if (next.length !== before.length) user.savedMessages = next;
    return { ok: true as const, value: { count: next.length } };
  });
}

function labelOf(db: DbStore, subjectId: string, channelId: string): { label: string; groupName: string | null } | null {
  if (isDmChannel(channelId)) {
    const pair = parseDmChannel(channelId);
    const peer = pair ? pair.find((id) => id !== subjectId) : undefined;
    return peer ? { label: `Conversa com ${displayNameOf(db.get(), peer)}`, groupName: null } : null;
  }
  const found = findChannelForMember(db, subjectId, channelId);
  return found ? { label: `# ${found.channel.name}`, groupName: found.group.name } : null;
}

/**
 * A lista, da mais recente salva para a mais antiga. Quem perdeu o acesso ao canal fica de fora (volta se o acesso voltar);
 * mensagem apagada sai da lista de vez.
 */
export async function listSaved(db: DbStore, store: MessageStore, subjectId: string): Promise<SavedItem[]> {
  const saved: SavedMessageRecord[] = userOf(db, subjectId)?.savedMessages ?? [];
  if (saved.length === 0) return [];
  const items: SavedItem[] = [];
  const gone: SavedMessageRecord[] = [];
  for (const entry of [...saved].sort((a, b) => b.savedAt - a.savedAt)) {
    const where = labelOf(db, subjectId, entry.channelId);
    if (!where || !accessFor(db, subjectId, entry.channelId)) continue;
    const message = await store.get(entry.channelId, entry.messageId);
    if (!message) {
      gone.push(entry);
      continue;
    }
    items.push({ savedAt: entry.savedAt, channelId: entry.channelId, channelLabel: where.label, groupName: where.groupName, message: toMessageView(db, message, subjectId) });
  }
  if (gone.length > 0) {
    await db.update((data) => {
      const user = data.users.find((u) => u.id === subjectId);
      if (!user?.savedMessages) return;
      const next = user.savedMessages.filter((s) => !gone.some((g) => g.channelId === s.channelId && g.messageId === s.messageId));
      if (next.length === 0) delete user.savedMessages;
      else user.savedMessages = next;
    });
  }
  return items;
}
