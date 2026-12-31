import path from "node:path";
import { openJsonStore } from "../storage/jsonStore.js";
import { foldText } from "../search/fold.js";
import { applyReaction } from "./social.js";
import type { ListOptions, ListResult, MessagePatch, MessageStore, NewMessage, StoredMessage } from "./store.js";

interface FileData {
  nextId: number;
  channels: Record<string, StoredMessage[]>;
}

/** Mensagens num arquivo JSON (`messages.json` em DATA_DIR). É o modo local, sem Postgres. */
export async function openFileMessageStore(dataDir: string): Promise<MessageStore> {
  const store = await openJsonStore<FileData>(path.join(dataDir, "messages.json"), () => ({ nextId: 1, channels: {} }));

  function listOf(channelId: string): StoredMessage[] {
    return store.get().channels[channelId] ?? [];
  }

  return {
    add(message: NewMessage, keep: number) {
      return store.update((data) => {
        const stored: StoredMessage = { id: data.nextId++, ...message };
        const list = (data.channels[message.channelId] ??= []);
        list.push(stored);
        if (list.length > keep) list.splice(0, list.length - keep);
        return stored;
      });
    },

    async list(channelId: string, { before, after, limit, threadId }: ListOptions): Promise<ListResult> {
      const all = listOf(channelId).filter((m) => (threadId === undefined ? !m.threadId : m.threadId === threadId));
      if (after !== undefined) {
        const newer = all.filter((m) => m.id > after);
        return { messages: newer.slice(0, limit), hasMore: newer.length > limit };
      }
      const older = before === undefined ? all : all.filter((m) => m.id < before);
      return { messages: older.slice(-limit), hasMore: older.length > limit };
    },

    async get(channelId, id) {
      return listOf(channelId).find((m) => m.id === id) ?? null;
    },

    async patch(channelId, id, changes: MessagePatch) {
      if (!listOf(channelId).some((m) => m.id === id)) return null;
      return store.update((data) => {
        const message = (data.channels[channelId] ?? []).find((m) => m.id === id);
        if (!message) return null;
        if (changes.body !== undefined) message.body = changes.body;
        if (changes.editedAt !== undefined) message.editedAt = changes.editedAt;
        if (changes.pinnedAt !== undefined) message.pinnedAt = changes.pinnedAt;
        if (changes.pinnedBy !== undefined) message.pinnedBy = changes.pinnedBy;
        if (changes.thread !== undefined) message.thread = changes.thread;
        return message;
      });
    },

    async search(channelIds, needle, limit) {
      const hits: StoredMessage[] = [];
      for (const channelId of channelIds) {
        for (const message of listOf(channelId)) if (message.body && foldText(message.body).includes(needle)) hits.push(message);
      }
      return hits.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id).slice(0, limit);
    },

    async countActiveThreads(channelIds, since) {
      const counts: Record<string, number> = {};
      for (const channelId of channelIds) {
        const n = listOf(channelId).filter((m) => m.thread && !m.threadId && m.thread.archivedAt === null && m.thread.lastAt > since).length;
        if (n > 0) counts[channelId] = n;
      }
      return counts;
    },

    async threads(channelId) {
      return listOf(channelId)
        .filter((m) => m.thread)
        .sort((a, b) => (b.thread?.lastAt ?? 0) - (a.thread?.lastAt ?? 0) || b.id - a.id);
    },

    async touchThread(channelId, parentId, delta, lastAt) {
      if (!listOf(channelId).some((m) => m.id === parentId && m.thread)) return null;
      return store.update((data) => {
        const message = (data.channels[channelId] ?? []).find((m) => m.id === parentId);
        if (!message?.thread) return null;
        message.thread = { ...message.thread, replies: Math.max(0, message.thread.replies + delta), lastAt: lastAt ?? message.thread.lastAt };
        return message;
      });
    },

    async removeThread(channelId, parentId) {
      const gone = listOf(channelId).filter((m) => m.threadId === parentId);
      if (gone.length === 0) return [];
      await store.update((data) => {
        data.channels[channelId] = (data.channels[channelId] ?? []).filter((m) => m.threadId !== parentId);
      });
      return gone;
    },

    async searchThreads(channelIds, needle, limit) {
      const hits: StoredMessage[] = [];
      for (const channelId of channelIds) {
        for (const message of listOf(channelId)) if (message.thread && foldText(message.thread.title).includes(needle)) hits.push(message);
      }
      return hits.sort((a, b) => (b.thread?.lastAt ?? 0) - (a.thread?.lastAt ?? 0)).slice(0, limit);
    },

    async pinned(channelId) {
      return listOf(channelId)
        .filter((m) => m.pinnedAt)
        .sort((a, b) => (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0));
    },

    async remove(channelId, id) {
      if (!listOf(channelId).some((m) => m.id === id)) return false;
      await store.update((data) => {
        data.channels[channelId] = (data.channels[channelId] ?? []).filter((m) => m.id !== id);
      });
      return true;
    },

    async react(channelId, id, emoji, userId, on) {
      const found = listOf(channelId).find((m) => m.id === id);
      if (!found) return { ok: false, reason: "not-found" } as const;
      const next = applyReaction(found.reactions ?? [], emoji, userId, on);
      if (!next) return { ok: false, reason: "limit" } as const;
      return store.update((data) => {
        const message = (data.channels[channelId] ?? []).find((m) => m.id === id);
        if (!message) return { ok: false, reason: "not-found" } as const;
        message.reactions = next;
        return { ok: true, message } as const;
      });
    },

    async removeChannels(channelIds) {
      if (!channelIds.some((id) => store.get().channels[id])) return;
      await store.update((data) => {
        for (const id of channelIds) delete data.channels[id];
      });
    },

    async attachmentKeys() {
      const keys = new Set<string>();
      for (const list of Object.values(store.get().channels)) for (const m of list) if (m.attachment) keys.add(m.attachment.key);
      return keys;
    },

    flush: () => store.flush(),
  };
}
