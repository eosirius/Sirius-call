import type { SqlPool } from "../storage/sql.js";
import { escapeLike, PG_FROM, PG_TO } from "../search/fold.js";
import { isAttachment } from "./media.js";
import { applyReaction, isReactionList, isReply } from "./social.js";
import { isThreadMeta, type ListOptions, type ListResult, type MessagePatch, type MessageStore, type NewMessage, type StoredMessage } from "./store.js";

function toStored(row: Record<string, unknown>): StoredMessage {
  return {
    id: Number(row.id),
    channelId: String(row.channel_id),
    authorId: String(row.author_id),
    authorName: String(row.author_name),
    body: String(row.body),
    attachment: isAttachment(row.attachment) ? row.attachment : null,
    sticker: typeof row.sticker === "string" ? row.sticker : null,
    reactions: isReactionList(row.reactions) ? row.reactions : [],
    replyTo: isReply(row.reply_to) ? row.reply_to : null,
    editedAt: row.edited_at === null || row.edited_at === undefined ? null : Number(row.edited_at),
    pinnedAt: row.pinned_at === null || row.pinned_at === undefined ? null : Number(row.pinned_at),
    pinnedBy: typeof row.pinned_by === "string" ? row.pinned_by : null,
    threadId: row.thread_id === null || row.thread_id === undefined ? null : Number(row.thread_id),
    thread: isThreadMeta(row.thread) ? row.thread : null,
    createdAt: Number(row.created_at),
  };
}

const COLUMNS = "id, channel_id, author_id, author_name, body, attachment, sticker, reactions, reply_to, edited_at, pinned_at, pinned_by, thread_id, thread, created_at";

/** Mensagens na tabela `messages` do Postgres (criada em `ensureSchema`). */
export function openPgMessageStore(pool: SqlPool): MessageStore {
  return {
    async add(message: NewMessage, keep: number) {
      // Uma única consulta: grava a mensagem nova e apaga o que passou do limite (cada ida ao banco custa tempo, principalmente no Neon).
      // O DELETE enxerga o canal sem a mensagem nova, então mantém as `keep - 1` antigas mais a nova = `keep` no total.
      const result = await pool.query(
        `WITH inserted AS (
           INSERT INTO messages (channel_id, author_id, author_name, body, created_at, attachment, sticker, reply_to, thread_id)
           VALUES ($1, $2, $3, $4, $5, $7::jsonb, $8, $9::jsonb, $10) RETURNING ${COLUMNS}
         ), pruned AS (
           DELETE FROM messages
            WHERE channel_id = $1
              AND id <= (SELECT id FROM messages WHERE channel_id = $1 ORDER BY id DESC OFFSET $6 LIMIT 1)
         )
         SELECT ${COLUMNS} FROM inserted`,
        [message.channelId, message.authorId, message.authorName, message.body, message.createdAt, keep - 1, message.attachment ? JSON.stringify(message.attachment) : null, message.sticker ?? null, message.replyTo ? JSON.stringify(message.replyTo) : null, message.threadId ?? null]
      );
      return toStored(result.rows[0]);
    },

    async list(channelId: string, { before, after, limit, threadId }: ListOptions): Promise<ListResult> {
      // Sem `threadId`: só as mensagens do canal (as respostas de tópicos ficam de fora). Com ele: só as respostas daquele tópico.
      const params: unknown[] = [channelId];
      let where = "channel_id = $1";
      if (threadId === undefined) where += " AND thread_id IS NULL";
      else {
        params.push(threadId);
        where += ` AND thread_id = $${params.length}`;
      }
      if (after !== undefined) {
        params.push(after, limit + 1);
        const result = await pool.query(`SELECT ${COLUMNS} FROM messages WHERE ${where} AND id > $${params.length - 1} ORDER BY id ASC LIMIT $${params.length}`, params);
        const rows = result.rows.map(toStored);
        return { messages: rows.slice(0, limit), hasMore: rows.length > limit };
      }
      if (before !== undefined) {
        params.push(before);
        where += ` AND id < $${params.length}`;
      }
      params.push(limit + 1);
      const result = await pool.query(`SELECT ${COLUMNS} FROM messages WHERE ${where} ORDER BY id DESC LIMIT $${params.length}`, params);
      const rows = result.rows.map(toStored);
      return { messages: rows.slice(0, limit).reverse(), hasMore: rows.length > limit };
    },

    async get(channelId, id) {
      const result = await pool.query(`SELECT ${COLUMNS} FROM messages WHERE channel_id = $1 AND id = $2`, [channelId, id]);
      return result.rows[0] ? toStored(result.rows[0]) : null;
    },

    async patch(channelId, id, changes: MessagePatch) {
      // Só colunas conhecidas entram na consulta (nunca texto vindo de fora no nome da coluna).
      const columns: [string, unknown][] = [];
      if (changes.body !== undefined) columns.push(["body", changes.body]);
      if (changes.editedAt !== undefined) columns.push(["edited_at", changes.editedAt]);
      if (changes.pinnedAt !== undefined) columns.push(["pinned_at", changes.pinnedAt]);
      if (changes.pinnedBy !== undefined) columns.push(["pinned_by", changes.pinnedBy]);
      if (changes.thread !== undefined) columns.push(["thread", changes.thread ? JSON.stringify(changes.thread) : null]);
      if (columns.length === 0) return this.get(channelId, id);
      const sets = columns.map(([name], i) => `${name} = $${i + 3}${name === "thread" ? "::jsonb" : ""}`).join(", ");
      const result = await pool.query(
        `UPDATE messages SET ${sets} WHERE channel_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
        [channelId, id, ...columns.map(([, value]) => value)]
      );
      return result.rows[0] ? toStored(result.rows[0]) : null;
    },

    async search(channelIds, needle, limit) {
      if (channelIds.length === 0) return [];
      // Mesma conta do arquivo: minúsculas e sem acento dos dois lados. `$2` é só dado (nunca vira SQL) e o LIKE está escapado.
      const result = await pool.query(
        `SELECT ${COLUMNS} FROM messages
          WHERE channel_id = ANY($1::text[]) AND body <> ''
            AND translate(lower(body), '${PG_FROM}', '${PG_TO}') LIKE $2 ESCAPE '\\'
          ORDER BY id DESC LIMIT $3`,
        [channelIds, `%${escapeLike(needle)}%`, limit]
      );
      return result.rows.map(toStored);
    },

    async countActiveThreads(channelIds, since) {
      if (channelIds.length === 0) return {};
      const result = await pool.query(
        `SELECT channel_id, count(*)::int AS n FROM messages
          WHERE channel_id = ANY($1) AND thread IS NOT NULL AND thread_id IS NULL
            AND thread->>'archivedAt' IS NULL AND (thread->>'lastAt')::bigint > $2::bigint
          GROUP BY channel_id`,
        [channelIds, since]
      );
      const counts: Record<string, number> = {};
      for (const row of result.rows) counts[String(row.channel_id)] = Number(row.n);
      return counts;
    },

    async threads(channelId) {
      const result = await pool.query(`SELECT ${COLUMNS} FROM messages WHERE channel_id = $1 AND thread IS NOT NULL ORDER BY (thread->>'lastAt')::bigint DESC, id DESC`, [channelId]);
      return result.rows.map(toStored);
    },

    async touchThread(channelId, parentId, delta, lastAt) {
      // Uma consulta só, feita no banco (duas respostas ao mesmo tempo não perdem a conta). `lastAt` null mantém a hora que já está.
      const result = await pool.query(
        `UPDATE messages
            SET thread = jsonb_set(
                  jsonb_set(thread, '{replies}', to_jsonb(GREATEST(0, (thread->>'replies')::int + $3::int))),
                  '{lastAt}', to_jsonb(COALESCE($4::bigint, (thread->>'lastAt')::bigint)))
          WHERE channel_id = $1 AND id = $2 AND thread IS NOT NULL
          RETURNING ${COLUMNS}`,
        [channelId, parentId, delta, lastAt]
      );
      return result.rows[0] ? toStored(result.rows[0]) : null;
    },

    async removeThread(channelId, parentId) {
      const result = await pool.query(`DELETE FROM messages WHERE channel_id = $1 AND thread_id = $2 RETURNING ${COLUMNS}`, [channelId, parentId]);
      return result.rows.map(toStored);
    },

    async searchThreads(channelIds, needle, limit) {
      if (channelIds.length === 0) return [];
      const result = await pool.query(
        `SELECT ${COLUMNS} FROM messages
          WHERE channel_id = ANY($1::text[]) AND thread IS NOT NULL
            AND translate(lower(thread->>'title'), '${PG_FROM}', '${PG_TO}') LIKE $2 ESCAPE '\\'
          ORDER BY (thread->>'lastAt')::bigint DESC LIMIT $3`,
        [channelIds, `%${escapeLike(needle)}%`, limit]
      );
      return result.rows.map(toStored);
    },

    async pinned(channelId) {
      const result = await pool.query(`SELECT ${COLUMNS} FROM messages WHERE channel_id = $1 AND pinned_at IS NOT NULL ORDER BY pinned_at DESC`, [channelId]);
      return result.rows.map(toStored);
    },

    async remove(channelId, id) {
      const result = await pool.query("DELETE FROM messages WHERE channel_id = $1 AND id = $2", [channelId, id]);
      return (result.rowCount ?? 0) > 0;
    },

    async react(channelId, id, emoji, userId, on) {
      // Sem transação: lê, calcula e grava só se ninguém mexeu nas reações nesse meio tempo (senão, tenta de novo).
      for (let attempt = 0; attempt < 6; attempt++) {
        const result = await pool.query(`SELECT ${COLUMNS} FROM messages WHERE channel_id = $1 AND id = $2`, [channelId, id]);
        if (!result.rows[0]) return { ok: false, reason: "not-found" } as const;
        const message = toStored(result.rows[0]);
        const before = message.reactions ?? [];
        const next = applyReaction(before, emoji, userId, on);
        if (!next) return { ok: false, reason: "limit" } as const;
        const saved = await pool.query(
          "UPDATE messages SET reactions = $3::jsonb WHERE channel_id = $1 AND id = $2 AND COALESCE(reactions, '[]'::jsonb) = $4::jsonb",
          [channelId, id, JSON.stringify(next), JSON.stringify(before)]
        );
        if ((saved.rowCount ?? 0) > 0) return { ok: true, message: { ...message, reactions: next } } as const;
      }
      return { ok: false, reason: "limit" } as const;
    },

    async removeChannels(channelIds) {
      if (channelIds.length === 0) return;
      await pool.query("DELETE FROM messages WHERE channel_id = ANY($1::text[])", [channelIds]);
    },

    async attachmentKeys() {
      const result = await pool.query("SELECT attachment->>'key' AS key FROM messages WHERE attachment IS NOT NULL");
      return new Set(result.rows.map((row) => String(row.key)));
    },

    async flush() {
      // Cada gravação já espera o banco responder: nada fica pendente.
    },
  };
}
