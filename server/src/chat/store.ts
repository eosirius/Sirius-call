// Armazenamento das mensagens de texto dos canais. Duas versões com o mesmo contrato:
// `storeFile.ts` (arquivo em DATA_DIR, modo local) e `storePg.ts` (tabela `messages` no Postgres).

import type { MessageAttachment } from "./media.js";
import type { MessageReply, ReactResult, StoredReaction } from "./social.js";

/**
 * Um tópico (thread) nasce de uma mensagem do canal: ela vira a "mensagem de origem" e guarda isto. As respostas do tópico são
 * mensagens comuns do mesmo canal com `threadId` = id da origem (ficam fora da lista principal do canal). Veja chat/threads.ts.
 */
export interface ThreadMeta {
  title: string;
  createdBy: string;
  createdAt: number;
  /** Quando houve a última resposta (ou a abertura/reabertura). Sem resposta por 24 h, o tópico se arquiva sozinho. */
  lastAt: number;
  replies: number;
  /** Arquivado à mão (null = não). O arquivamento por tempo é calculado na leitura, não é guardado. */
  archivedAt: number | null;
}

export function isThreadMeta(value: unknown): value is ThreadMeta {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.title === "string" && typeof v.createdBy === "string" && typeof v.createdAt === "number" && typeof v.lastAt === "number" && typeof v.replies === "number" && (v.archivedAt === null || typeof v.archivedAt === "number");
}

/** Uma mensagem como fica guardada. O avatar não vai junto: é lido na hora, para valer o mais recente. */
export interface StoredMessage {
  /** Cresce sempre, dentro de um canal e no servidor todo: serve de ordem e de "a partir de". */
  id: number;
  channelId: string;
  authorId: string;
  /** O nome da pessoa no momento em que escreveu. */
  authorName: string;
  /** Texto (ou a legenda de uma foto/vídeo). Vazio quando a mensagem é só uma figurinha ou só uma mídia. */
  body: string;
  /** Foto ou vídeo anexado. */
  attachment?: MessageAttachment | null;
  /** Figurinha: "s:<nome>" (livres) ou "r:<conquista>" (raras); ids antigos "s:<avatar>.<ação>" ainda podem existir em mensagens velhas. Veja chat/stickers.ts. */
  sticker?: string | null;
  /** Reações com emoji, na ordem em que apareceram. */
  reactions?: StoredReaction[];
  /** A mensagem que esta responde (resumo guardado). */
  replyTo?: MessageReply | null;
  /** Quando o texto foi editado pela última vez (null/ausente = nunca). */
  editedAt?: number | null;
  /** Mensagem fixada: quando e por quem (null/ausente = não fixada). */
  pinnedAt?: number | null;
  pinnedBy?: string | null;
  /** Resposta dentro de um tópico: o id da mensagem de origem (null/ausente = mensagem normal do canal). */
  threadId?: number | null;
  /** Só na mensagem de origem: os dados do tópico (null/ausente = não tem tópico). */
  thread?: ThreadMeta | null;
  createdAt: number;
}

/** O que dá para mudar numa mensagem já gravada (o resto é fixo). */
export type MessagePatch = Partial<Pick<StoredMessage, "body" | "editedAt" | "pinnedAt" | "pinnedBy" | "thread">>;

export interface NewMessage {
  channelId: string;
  authorId: string;
  authorName: string;
  body: string;
  attachment?: MessageAttachment | null;
  sticker?: string | null;
  replyTo?: MessageReply | null;
  threadId?: number | null;
  createdAt: number;
}

export interface ListOptions {
  /** Sem isto, só as mensagens do canal (as respostas de tópicos ficam de fora). Com o id da origem: só as respostas desse tópico. */
  threadId?: number;
  /** Só as anteriores a este id (para carregar o histórico para cima). */
  before?: number;
  /** Só as posteriores a este id (para recuperar o que passou enquanto a conexão caiu). */
  after?: number;
  limit: number;
}

export interface ListResult {
  /** Da mais antiga para a mais nova. */
  messages: StoredMessage[];
  /** Há mais mensagens além destas? (para `before`: mais antigas; para `after`: mais novas). */
  hasMore: boolean;
}

export interface MessageStore {
  /** Grava a mensagem e apaga as mais antigas do canal que passarem de `keep`. */
  add(message: NewMessage, keep: number): Promise<StoredMessage>;
  /** Sem `before`/`after`: as mais recentes. */
  list(channelId: string, options: ListOptions): Promise<ListResult>;
  get(channelId: string, id: number): Promise<StoredMessage | null>;
  /** Muda o texto, a marca de editada ou a de fixada. Devolve a mensagem nova, ou null se ela não existe mais. */
  patch(channelId: string, id: number, changes: MessagePatch): Promise<StoredMessage | null>;
  /** As mensagens fixadas do canal, da fixada mais recentemente para a mais antiga. */
  pinned(channelId: string): Promise<StoredMessage[]>;
  /** Devolve false se a mensagem não existia. */
  remove(channelId: string, id: number): Promise<boolean>;
  /** Quantos tópicos ativos (sem arquivo manual e com resposta depois de `since`) há em cada canal dado. Canais sem tópico ativo não aparecem. */
  countActiveThreads(channelIds: string[], since: number): Promise<Record<string, number>>;
  /** Soma (`on`) ou tira a reação de `userId`. A mensagem devolvida já tem a lista nova. */
  react(channelId: string, id: number, emoji: string, userId: string, on: boolean): Promise<ReactResult>;
  /**
   * Busca de texto: as mensagens (mais novas primeiro) dos canais dados cujo texto contém `needle`, já "dobrado"
   * (minúsculas e sem acento, veja search/fold.ts). Só o texto (`body`) conta.
   */
  search(channelIds: string[], needle: string, limit: number): Promise<StoredMessage[]>;
  /** As mensagens de origem de tópico do canal, da que teve resposta mais recentemente para a mais antiga. */
  threads(channelId: string): Promise<StoredMessage[]>;
  /** Soma `delta` ao número de respostas do tópico e, se `lastAt` não for null, marca a hora da última. Devolve a origem nova (null = sem tópico). */
  touchThread(channelId: string, parentId: number, delta: number, lastAt: number | null): Promise<StoredMessage | null>;
  /** Apaga as respostas de um tópico (a origem fica) e devolve as apagadas (para limpar as mídias delas). */
  removeThread(channelId: string, parentId: number): Promise<StoredMessage[]>;
  /** Como `search`, mas pelo título dos tópicos. */
  searchThreads(channelIds: string[], needle: string, limit: number): Promise<StoredMessage[]>;
  /** As chaves de todas as mídias que alguma mensagem ainda usa (para a faxina do armazenamento de mídia). */
  attachmentKeys(): Promise<Set<string>>;
  /** Apaga tudo dos canais (quando o canal ou o grupo é apagado). */
  removeChannels(channelIds: string[]): Promise<void>;
  flush(): Promise<void>;
}

let current: MessageStore | null = null;

export function setMessageStore(store: MessageStore): MessageStore {
  current = store;
  return store;
}

export function getMessageStore(): MessageStore {
  if (!current) throw new Error("O armazenamento de mensagens ainda não foi iniciado.");
  return current;
}
