import type { ChatMessage, ChatPage, ChatReaction, DirectCallEvent } from "../api";
import { isDirectChannel } from "./direct";

// O estado do chat no navegador: mensagens de cada canal, quantas ainda não foram lidas e se a conexão
// de tempo real está de pé. É um "store" simples (sem React) para poder ser testado sozinho; os componentes
// o enxergam por useSyncExternalStore (veja hooks/useChat.ts).

/** Quantas mensagens por canal ficam na memória (o servidor guarda 500). */
export const MAX_IN_MEMORY = 500;

export type ChannelStatus = "idle" | "loading" | "ready" | "error";

export interface ChannelChat {
  status: ChannelStatus;
  /** Da mais antiga para a mais nova. */
  messages: ChatMessage[];
  /** Há histórico mais antigo no servidor? */
  hasMore: boolean;
  loadingMore: boolean;
  error: string | null;
}

export type Connection = "connecting" | "online" | "offline";

const EMPTY: ChannelChat = { status: "idle", messages: [], hasMore: false, loadingMore: false, error: null };

function merge(existing: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return existing;
  const known = new Set(existing.map((m) => m.id));
  const fresh = incoming.filter((m) => !known.has(m.id));
  if (fresh.length === 0) return existing;
  const all = [...existing, ...fresh].sort((a, b) => a.id - b.id);
  return all.length > MAX_IN_MEMORY ? all.slice(all.length - MAX_IN_MEMORY) : all;
}

export class ChatStore {
  private channels = new Map<string, ChannelChat>();
  /** Mensagens que chegaram enquanto o histórico do canal ainda carregava. */
  private pending = new Map<string, ChatMessage[]>();
  private unread = new Map<string, number>();
  private listeners = new Set<() => void>();
  private friendsListeners = new Set<() => void>();
  private callListeners = new Set<(event: DirectCallEvent) => void>();
  private selfId: string | null = null;
  private activeChannel: string | null = null;
  private connectionState: Connection = "connecting";
  private totalUnread = 0;
  /** Canais de constelações silenciadas: não contam não lidas. */
  private muted: ReadonlySet<string> = new Set();
  /** Chamado quando chega uma mensagem de outra pessoa que não está à vista (o app toca o som de notificação, se estiver ligado). */
  private notifier: (() => void) | null = null;

  constructor(private readonly isVisible: () => boolean = () => typeof document === "undefined" || !document.hidden) {}

  // ---- Leitura (estável entre mudanças: serve para useSyncExternalStore) ----

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Quem quer saber quando a lista de amigos pode ter mudado (aviso do servidor, ou chegou/saiu uma mensagem direta). */
  onFriendsSignal = (listener: () => void): (() => void) => {
    this.friendsListeners.add(listener);
    return () => this.friendsListeners.delete(listener);
  };

  /** Quem quer saber das ligações diretas (tocando, atendida, encerrada). */
  onCallEvent = (listener: (event: DirectCallEvent) => void): (() => void) => {
    this.callListeners.add(listener);
    return () => this.callListeners.delete(listener);
  };

  signalCall(event: DirectCallEvent): void {
    for (const listener of [...this.callListeners]) listener(event);
  }

  /** Pede para a lista de amigos consultar o servidor de novo. */
  signalFriends(): void {
    for (const listener of [...this.friendsListeners]) listener();
  }

  getChannel = (channelId: string): ChannelChat => this.channels.get(channelId) ?? EMPTY;
  getUnread = (channelId: string): number => this.unread.get(channelId) ?? 0;
  getTotalUnread = (): number => this.totalUnread;
  getConnection = (): Connection => this.connectionState;

  /** Canais com mensagens carregadas (para recuperar o que passou quando a conexão volta). */
  loadedChannels(): { channelId: string; lastId: number | null }[] {
    const result: { channelId: string; lastId: number | null }[] = [];
    for (const [channelId, chat] of this.channels) {
      if (chat.status !== "ready") continue;
      result.push({ channelId, lastId: chat.messages.length > 0 ? chat.messages[chat.messages.length - 1].id : null });
    }
    return result;
  }

  // ---- Escrita ----

  setNotifier(fn: (() => void) | null): void {
    this.notifier = fn;
  }

  setSelf(id: string | null): void {
    this.selfId = id;
  }

  setConnection(state: Connection): void {
    if (this.connectionState === state) return;
    this.connectionState = state;
    this.emit();
  }

  /** O canal que está aberto na tela agora: o que chega nele conta como lido. */
  setActive(channelId: string | null): void {
    this.activeChannel = channelId;
    if (channelId) this.markRead(channelId);
  }

  /** Chame quando a aba volta a ficar visível. */
  refreshVisibility(): void {
    if (this.activeChannel && this.isVisible()) this.markRead(this.activeChannel);
  }

  markRead(channelId: string): void {
    const count = this.unread.get(channelId) ?? 0;
    if (count === 0) return;
    this.unread.delete(channelId);
    this.totalUnread -= count;
    this.emit();
  }

  beginLoad(channelId: string): void {
    this.set(channelId, { ...this.getChannel(channelId), status: "loading", error: null });
  }

  loadFailed(channelId: string, error: string): void {
    this.set(channelId, { ...this.getChannel(channelId), status: "error", error });
  }

  /** A primeira página (as mensagens mais recentes). */
  setHistory(channelId: string, page: ChatPage): void {
    const buffered = this.pending.get(channelId) ?? [];
    this.pending.delete(channelId);
    this.set(channelId, {
      status: "ready",
      messages: merge(page.messages, buffered),
      hasMore: page.hasMore,
      loadingMore: false,
      error: null,
    });
    // O que o servidor entregou já está na tela: não conta como não lido.
    this.markRead(channelId);
  }

  beginLoadMore(channelId: string): void {
    this.set(channelId, { ...this.getChannel(channelId), loadingMore: true, error: null });
  }

  loadMoreFailed(channelId: string, error: string): void {
    this.set(channelId, { ...this.getChannel(channelId), loadingMore: false, error });
  }

  /** Uma página de histórico mais antigo, colocada antes das mensagens atuais. */
  prependHistory(channelId: string, page: ChatPage): void {
    const chat = this.getChannel(channelId);
    this.set(channelId, { ...chat, messages: merge(chat.messages, page.messages), hasMore: page.hasMore, loadingMore: false });
  }

  /** Mensagens mais novas que a última conhecida (recuperação depois de uma queda). */
  appendNewer(channelId: string, messages: ChatMessage[]): void {
    const chat = this.getChannel(channelId);
    const merged = merge(chat.messages, messages);
    if (merged !== chat.messages) this.set(channelId, { ...chat, messages: merged });
  }

  /** Uma mensagem nova (do tempo real, ou a que eu mesmo acabei de enviar). */
  receive(message: ChatMessage): void {
    const { channelId } = message;
    const chat = this.getChannel(channelId);

    if (chat.status === "loading") {
      this.pending.set(channelId, [...(this.pending.get(channelId) ?? []), message]);
    } else if (chat.status === "ready") {
      const merged = merge(chat.messages, [message]);
      if (merged === chat.messages) return; // já tínhamos (a resposta do envio e o tempo real trazem a mesma)
      this.channels.set(channelId, { ...chat, messages: merged });
    } else if (message.authorId === this.selfId) {
      return;
    }

    const mine = message.authorId === this.selfId;
    const seen = this.activeChannel === channelId && this.isVisible();
    if (isDirectChannel(channelId)) {
      // As não lidas das conversas diretas são contadas pelo servidor (valem também para o que chegou com o app fechado).
      this.signalFriends();
      if (!mine && !seen) this.notifier?.();
    } else if (!mine && !seen && !this.muted.has(channelId)) {
      this.unread.set(channelId, (this.unread.get(channelId) ?? 0) + 1);
      this.totalUnread += 1;
      this.notifier?.();
    }
    this.emit();
  }

  removeMessage(channelId: string, id: number): void {
    if (isDirectChannel(channelId)) this.signalFriends();
    const chat = this.getChannel(channelId);
    if (!chat.messages.some((m) => m.id === id)) return;
    this.set(channelId, { ...chat, messages: chat.messages.filter((m) => m.id !== id) });
  }

  /** As reações de uma mensagem mudaram (de qualquer pessoa): troca a lista inteira. */
  setReactions(channelId: string, id: number, reactions: ChatReaction[]): void {
    const chat = this.getChannel(channelId);
    const index = chat.messages.findIndex((m) => m.id === id);
    if (index === -1) {
      // A mensagem ainda está no balde de quem chegou durante o carregamento do histórico.
      const buffered = this.pending.get(channelId);
      const at = buffered?.findIndex((m) => m.id === id) ?? -1;
      if (buffered && at !== -1) this.pending.set(channelId, buffered.map((m, i) => (i === at ? { ...m, reactions } : m)));
      return;
    }
    const messages = chat.messages.slice();
    messages[index] = { ...messages[index], reactions };
    this.set(channelId, { ...chat, messages });
  }

  /** Quais canais estão silenciados agora (constelações silenciadas): as não lidas deles somem e não voltam a contar. */
  setMuted(channelIds: ReadonlySet<string>): void {
    this.muted = channelIds;
    let changed = false;
    for (const id of channelIds) {
      const count = this.unread.get(id) ?? 0;
      if (count === 0) continue;
      this.unread.delete(id);
      this.totalUnread -= count;
      changed = true;
    }
    if (changed) this.emit();
  }

  /** Sai da conta: esquece tudo. */
  reset(): void {
    this.channels.clear();
    this.pending.clear();
    this.unread.clear();
    this.totalUnread = 0;
    this.activeChannel = null;
    this.emit();
  }

  private set(channelId: string, chat: ChannelChat): void {
    this.channels.set(channelId, chat);
    this.emit();
  }

  private emit(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
