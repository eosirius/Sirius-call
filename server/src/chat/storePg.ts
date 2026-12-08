import type { SqlPool } from "../storage/sql.js";
import type { ListOptions, ListResult, MessageStore, NewMessage, StoredMessage } from "./store.js";

function toStored(row: Record<string, unknown>): StoredMessage {
  return {
    id: Number(row.id),
    channelId: String(row.channel_id),
    authorId: String(row.author_id),
    authorName: String(row.author_name),
    body: String(row.body),
    createdAt: Number(row.created_at),
  };
}

const COLUMNS = "id, channel_id, author_id, author_name, body, created_at";

/** Mensagens na tabela `messages` do Postgres (criada em `ensureSchema`). */
export function openPgMessageStore(pool: SqlPool): MessageStore {
  return {
    async add(message: NewMessage, keep: number) {
      const inserted = await pool.query(
        `INSERT INTO messages (channel_id, author_id, author_name, body, created_at)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
        [message.channelId, message.authorId, message.authorName, message.body, message.createdAt]
      );
      // Mantém só as `keep` mais recentes do canal.
      await pool.query(
        `DELETE FROM messages
          WHERE channel_id = $1
            AND id <= (SELECT id FROM messages WHERE channel_id = $1 ORDER BY id DESC OFFSET $2 LIMIT 1)`,
        [message.channelId, keep]
      );
      return toStored(inserted.rows[0]);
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

    async remove(channelId, id) {
      const result = await pool.query("DELETE FROM messages WHERE channel_id = $1 AND id = $2", [channelId, id]);
      return (result.rowCount ?? 0) > 0;
    },

    async removeChannels(channelIds) {
      if (channelIds.length === 0) return;
      await pool.query("DELETE FROM messages WHERE channel_id = ANY($1::text[])", [channelIds]);
    },

    async flush() {
      // Cada gravação já espera o banco responder: nada fica pendente.
    },
  };
}
