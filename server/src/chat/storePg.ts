import type { SqlPool } from "../storage/sql.js";
import { escapeLike, PG_FROM, PG_TO } from "../search/fold.js";
import { isAttachment } from "./media.js";
import { applyReaction, isReactionList, isReply } from "./social.js";
import type { ListOptions, ListResult, MessagePatch, MessageStore, NewMessage, StoredMessage } from "./store.js";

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
    createdAt: Number(row.created_at),
  };
}

const COLUMNS = "id, channel_id, author_id, author_name, body, attachment, sticker, reactions, reply_to, edited_at, pinned_at, pinned_by, created_at";

/** Mensagens na tabela `messages` do Postgres (criada em `ensureSchema`). */
export function openPgMessageStore(pool: SqlPool): MessageStore {
  return {
    async add(message: NewMessage, keep: number) {
      // Uma única consulta: grava a mensagem nova e apaga o que passou do limite (cada ida ao banco custa tempo, principalmente no Neon).
      // O DELETE enxerga o canal sem a mensagem nova, então mantém as `keep - 1` antigas mais a nova = `keep` no total.
      const result = await pool.query(
        `WITH inserted AS (
           INSERT INTO messages (channel_id, author_id, author_name, body, created_at, attachment, sticker, reply_to)
           VALUES ($1, $2, $3, $4, $5, $7::jsonb, $8, $9::jsonb) RETURNING ${COLUMNS}
         ), pruned AS (
           DELETE FROM messages
            WHERE channel_id = $1
              AND id <= (SELECT id FROM messages WHERE channel_id = $1 ORDER BY id DESC OFFSET $6 LIMIT 1)
         )
         SELECT ${COLUMNS} FROM inserted`,
        [message.channelId, message.authorId, message.authorName, message.body, message.createdAt, keep - 1, message.attachment ? JSON.stringify(message.attachment) : null, message.sticker ?? null, message.replyTo ? JSON.stringify(message.replyTo) : null]
      );
      return toStored(result.rows[0]);
    },

    async list(channelId: string, { before, after, limit }: ListOptions): Promise<ListResult> {
      if (after !== undefined) {
        const result = await pool.query(
          `SELECT ${COLUMNS} FROM messages WHERE channel_id = $1 AND id > $2 ORDER BY id ASC LIMIT $3`,
          [channelId, after, limit + 1]
        );
        const rows = result.rows.map(toStored);
        return { messages: rows.slice(0, limit), hasMore: rows.length > limit };
      }
      const result =
        before === undefined
          ? await pool.query(`SELECT ${COLUMNS} FROM messages WHERE channel_id = $1 ORDER BY id DESC LIMIT $2`, [channelId, limit + 1])
          : await pool.query(
              `SELECT ${COLUMNS} FROM messages WHERE channel_id = $1 AND id < $2 ORDER BY id DESC LIMIT $3`,
              [channelId, before, limit + 1]
            );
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
      if (columns.length === 0) return this.get(channelId, id);
      const sets = columns.map(([name], i) => `${name} = $${i + 3}`).join(", ");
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
