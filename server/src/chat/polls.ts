import { isGuestId } from "../auth/sessions.js";
import { groupOfChannel, nameInGroup } from "../groups/nicknames.js";
import type { DbStore } from "../storage/database.js";
import type { PollOption, PollRecord } from "../storage/types.js";
import { foldText } from "../search/fold.js";

// Enquetes do chat (/enquete). A mensagem do canal leva só o texto "📊 pergunta" (assim busca, prévia e aviso funcionam sem
// mudar nada); a enquete em si (opções, votos, encerrada) fica em `Database.polls`, chave `<canal>:<id da mensagem>`.
// Aqui: a leitura do comando, os dados e a visão que o app recebe. Quem pode votar/encerrar é decidido em pollActions.ts.

export const POLL_LIMITS = { question: 200, option: 100, minOptions: 2, maxOptions: 10, perChannel: 50, votersListed: 30 } as const;

/** Como o app vê uma enquete. `mine` (as minhas escolhas) só vem quando o servidor sabe quem está pedindo. */
export interface PollView {
  question: string;
  options: { id: string; text: string; votes: number; /** Quem votou (só se NÃO for anônima; até POLL_LIMITS.votersListed). */ voters?: { id: string; name: string }[] }[];
  /** Quantas pessoas diferentes votaram. */
  voterCount: number;
  anonymous: boolean;
  multiple: boolean;
  closed: boolean;
  closedAt: number | null;
  createdBy: string;
  mine?: string[];
}

export interface NewPoll {
  question: string;
  options: string[];
  anonymous: boolean;
  multiple: boolean;
}

export const pollKey = (channelId: string, messageId: number): string => `${channelId}:${messageId}`;

export const POLL_USAGE = '/enquete "Pizza ou sushi?" | pizza | sushi | hambúrguer   (opções: --anonima, --multipla)';

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;
const QUOTE_PAIRS: [string, string][] = [
  ['"', '"'],
  ["“", "”"],
  ["'", "'"],
  ["‘", "’"],
  ["«", "»"],
];

/** Tira aspas que envolvem o texto todo e espaços repetidos. */
function clean(text: string): string {
  let t = text.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  for (const [open, close] of QUOTE_PAIRS) {
    if (t.length >= 2 && t.startsWith(open) && t.endsWith(close)) {
      t = t.slice(1, -1).trim();
      break;
    }
  }
  return t;
}

// --anonima / --multipla (o iPhone troca "--" por "—": aceita os dois). Com ou sem acento.
const FLAG = /(^|\s)[-\u2013\u2014]{1,2}(an[oô]nim[ao]|m[uú]ltipl[ao]|multi)(?=\s|\||$)/giu;

/** Lê os argumentos de "/enquete": título, 2 a 10 opções separadas por "|" e as marcas opcionais. */
export function parsePollCommand(args: string): { ok: true; poll: NewPoll } | { ok: false; message: string } {
  let anonymous = false;
  let multiple = false;
  const withoutFlags = args.replace(FLAG, (_all, lead: string, name: string) => {
    if (foldText(name).startsWith("anon")) anonymous = true;
    else multiple = true;
    return lead;
  });
  const parts = withoutFlags.split("|").map(clean);
  const [question, ...options] = parts;
  if (!question) return { ok: false, message: `Faltou a pergunta. Exemplo: ${POLL_USAGE}` };
  if (question.length > POLL_LIMITS.question) return { ok: false, message: `A pergunta tem no máximo ${POLL_LIMITS.question} caracteres.` };
  if (options.some((o) => o.length === 0)) return { ok: false, message: `Há uma opção vazia. Exemplo: ${POLL_USAGE}` };
  if (options.length < POLL_LIMITS.minOptions) return { ok: false, message: `Dê pelo menos ${POLL_LIMITS.minOptions} opções, separadas por |. Exemplo: ${POLL_USAGE}` };
  if (options.length > POLL_LIMITS.maxOptions) return { ok: false, message: `No máximo ${POLL_LIMITS.maxOptions} opções.` };
  if (options.some((o) => o.length > POLL_LIMITS.option)) return { ok: false, message: `Cada opção tem no máximo ${POLL_LIMITS.option} caracteres.` };
  const seen = new Set<string>();
  for (const option of options) {
    const key = foldText(option);
    if (seen.has(key)) return { ok: false, message: `A opção "${option}" aparece duas vezes.` };
    seen.add(key);
  }
  return { ok: true, poll: { question, options, anonymous, multiple } };
}

/** O texto da mensagem que carrega a enquete. */
export const pollBody = (question: string): string => `📊 ${question}`;

export function getPoll(db: DbStore, channelId: string, messageId: number): PollRecord | null {
  return db.get().polls?.[pollKey(channelId, messageId)] ?? null;
}

/** Cria a enquete da mensagem `messageId`. Guarda no máximo POLL_LIMITS.perChannel por canal: as mais antigas se vão. */
export async function createPoll(db: DbStore, input: NewPoll & { channelId: string; messageId: number; createdBy: string }, now: number): Promise<PollRecord> {
  const options: PollOption[] = input.options.map((text, i) => ({ id: `o${i + 1}`, text }));
  const record: PollRecord = {
    channelId: input.channelId,
    messageId: input.messageId,
    question: input.question,
    options,
    votes: {},
    anonymous: input.anonymous,
    multiple: input.multiple,
    closed: false,
    closedAt: null,
    closedBy: null,
    createdBy: input.createdBy,
    createdAt: now,
  };
  await db.update((data) => {
    const polls = (data.polls ??= {});
    polls[pollKey(input.channelId, input.messageId)] = record;
    const mine = Object.entries(polls)
      .filter(([, p]) => p.channelId === input.channelId)
      .sort((a, b) => a[1].messageId - b[1].messageId);
    for (const [key] of mine.slice(0, Math.max(0, mine.length - POLL_LIMITS.perChannel))) delete polls[key];
  });
  return record;
}

export type VoteError = "not-found" | "poll-closed" | "bad-option";
export type PollResult<T> = { ok: true; value: T } | { ok: false; error: VoteError };

/**
 * Soma ou tira o voto de `subjectId`. `on` omitido = alterna (clicar de novo na mesma opção tira o voto). Enquete de escolha única:
 * votar em outra opção troca o voto. Encerrada não aceita voto.
 */
export async function castVote(db: DbStore, subjectId: string, channelId: string, messageId: number, optionId: unknown, on?: boolean): Promise<PollResult<PollRecord>> {
  return db.update((data) => {
    const poll = data.polls?.[pollKey(channelId, messageId)];
    if (!poll) return { ok: false, error: "not-found" } as const;
    if (poll.closed) return { ok: false, error: "poll-closed" } as const;
    if (typeof optionId !== "string" || !poll.options.some((o) => o.id === optionId)) return { ok: false, error: "bad-option" } as const;
    const current = poll.votes[subjectId] ?? [];
    const has = current.includes(optionId);
    const want = on === undefined ? !has : on;
    let next: string[];
    if (!want) next = current.filter((id) => id !== optionId);
    else next = poll.multiple ? [...current.filter((id) => id !== optionId), optionId] : [optionId];
    if (next.length === 0) delete poll.votes[subjectId];
    else poll.votes[subjectId] = next;
    return { ok: true, value: poll } as const;
  });
}

/** Encerra a enquete (trava os votos). Encerrar de novo não muda nada. */
export async function closePollRecord(db: DbStore, channelId: string, messageId: number, closedBy: string, now: number): Promise<PollResult<PollRecord>> {
  return db.update((data) => {
    const poll = data.polls?.[pollKey(channelId, messageId)];
    if (!poll) return { ok: false, error: "not-found" } as const;
    if (!poll.closed) {
      poll.closed = true;
      poll.closedAt = now;
      poll.closedBy = closedBy;
    }
    return { ok: true, value: poll } as const;
  });
}

export async function removePoll(db: DbStore, channelId: string, messageId: number): Promise<void> {
  if (!getPoll(db, channelId, messageId)) return;
  await db.update((data) => {
    if (data.polls) delete data.polls[pollKey(channelId, messageId)];
  });
}

/** Apaga as enquetes de canais que acabaram (canal ou constelação apagados). */
export async function removePollsOfChannels(db: DbStore, channelIds: readonly string[]): Promise<void> {
  const set = new Set(channelIds);
  const polls = db.get().polls;
  if (!polls || !Object.values(polls).some((p) => set.has(p.channelId))) return;
  await db.update((data) => {
    for (const [key, poll] of Object.entries(data.polls ?? {})) if (set.has(poll.channelId)) delete data.polls![key];
  });
}

function voterName(db: DbStore, channelId: string, subjectId: string): string {
  if (isGuestId(subjectId)) return db.get().sessions.find((s) => s.subjectId === subjectId)?.displayName ?? "Convidado";
  const account = db.get().users.find((u) => u.id === subjectId)?.username ?? "Alguém";
  const group = groupOfChannel(db, channelId);
  return group ? nameInGroup(group, subjectId, account) : account;
}

/** A enquete como o app a vê. Enquete anônima nunca diz quem votou; `viewerId` (se houver) devolve só as escolhas dele. */
export function pollView(db: DbStore, poll: PollRecord, viewerId?: string): PollView {
  const voters = Object.entries(poll.votes);
  return {
    question: poll.question,
    options: poll.options.map((option) => {
      const who = voters.filter(([, picked]) => picked.includes(option.id)).map(([id]) => id);
      return {
        id: option.id,
        text: option.text,
        votes: who.length,
        ...(poll.anonymous ? {} : { voters: who.slice(0, POLL_LIMITS.votersListed).map((id) => ({ id, name: voterName(db, poll.channelId, id) })) }),
      };
    }),
    voterCount: voters.length,
    anonymous: poll.anonymous,
    multiple: poll.multiple,
    closed: poll.closed,
    closedAt: poll.closedAt,
    createdBy: poll.createdBy,
    ...(viewerId !== undefined ? { mine: poll.votes[viewerId] ?? [] } : {}),
  };
}
