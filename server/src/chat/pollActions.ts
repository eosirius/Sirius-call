import { formatDuration } from "../groups/moderation.js";
import type { DbStore } from "../storage/database.js";
import { accessFor, type ChatError, type ChatResult } from "./chat.js";
import { castVote, closePollRecord, getPoll, pollView, type PollView } from "./polls.js";

// O que se pode fazer com uma enquete já criada: ver, votar e encerrar. Quem pode:
//  - ver: quem lê o canal;
//  - votar: quem lê o canal e pode reagir (cargo "chat.react"; fora de timeout), como uma reação;
//  - encerrar: quem criou a enquete, ou quem modera o canal com nível maior que o de quem criou (mesma regra de apagar mensagem).
// Apagar a enquete é apagar a mensagem (chat.ts `removeMessage`: autor ou moderação).

const fail = (error: ChatError, message?: string): { ok: false; error: ChatError; message?: string } => ({ ok: false, error, ...(message ? { message } : {}) });
const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value });

/** O que sai de uma ação: a enquete como vai para todos, as escolhas de quem agiu e quem recebe o aviso ao vivo. */
export interface PollOutcome {
  poll: PollView;
  mine: string[];
  recipients: string[];
}

export function readPoll(db: DbStore, subjectId: string, channelId: string, messageId: number): ChatResult<PollOutcome> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  const record = getPoll(db, channelId, messageId);
  if (!record) return fail("not-found");
  const view = pollView(db, record, subjectId);
  return ok({ poll: view, mine: view.mine ?? [], recipients: access.recipients });
}

export async function voteInPoll(db: DbStore, subjectId: string, channelId: string, messageId: number, optionId: unknown, on?: boolean, now: number = Date.now()): Promise<ChatResult<PollOutcome>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  if (!access.canReact) return fail("no-permission");
  if (access.timeoutUntil !== null && access.timeoutUntil > now) return fail("timeout", `Você está em timeout: faltam ${formatDuration(access.timeoutUntil - now)} para poder votar.`);
  const result = await castVote(db, subjectId, channelId, messageId, optionId, on);
  if (!result.ok) return fail(result.error);
  const view = pollView(db, result.value, subjectId);
  return ok({ poll: view, mine: view.mine ?? [], recipients: access.recipients });
}

export async function closePoll(db: DbStore, subjectId: string, channelId: string, messageId: number, now: number = Date.now()): Promise<ChatResult<PollOutcome & { changed: boolean }>> {
  const access = accessFor(db, subjectId, channelId);
  if (!access) return fail("not-found");
  const record = getPoll(db, channelId, messageId);
  if (!record) return fail("not-found");
  if (record.createdBy !== subjectId && !access.canModerate(record.createdBy)) return fail("forbidden", "Só quem criou a enquete (ou quem modera o canal) pode encerrá-la.");
  const wasClosed = record.closed;
  const result = await closePollRecord(db, channelId, messageId, subjectId, now);
  if (!result.ok) return fail(result.error);
  const view = pollView(db, result.value, subjectId);
  return ok({ poll: view, mine: view.mine ?? [], recipients: access.recipients, changed: !wasClosed });
}
