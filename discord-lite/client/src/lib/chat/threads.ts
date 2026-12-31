import type { ThreadSummary } from "../api";

// Tópicos (threads): cada tópico mostra as respostas dele como se fosse um "canal" próprio no ChatStore. A chave desse
// canal é `threadKey(canal, origem)`: o texto nunca é digitado nem vai para o servidor (lá, o tópico é o canal + o id da origem).

const SEPARATOR = "#t";

/** A chave de um tópico no ChatStore (as respostas dele ficam guardadas por ela). */
export function threadKey(channelId: string, threadId: number): string {
  return `${channelId}${SEPARATOR}${threadId}`;
}

/** O contrário de `threadKey`; null se a chave é de um canal comum. */
export function parseThreadKey(key: string): { channelId: string; threadId: number } | null {
  const at = key.lastIndexOf(SEPARATOR);
  if (at <= 0) return null;
  const id = key.slice(at + SEPARATOR.length);
  return /^\d{1,15}$/.test(id) ? { channelId: key.slice(0, at), threadId: Number(id) } : null;
}

/** O tópico está arquivado agora (à mão, ou o prazo de 24 h sem resposta já passou)? */
export function isThreadArchived(thread: Pick<ThreadSummary, "archived" | "archiveAt">, now: number = Date.now()): boolean {
  return thread.archived || (thread.archiveAt !== null && now >= thread.archiveAt);
}

/** "1 resposta", "3 respostas", "Sem respostas". */
export function repliesLabel(count: number): string {
  return count === 0 ? "Sem respostas" : count === 1 ? "1 resposta" : `${count} respostas`;
}
