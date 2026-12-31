import type { AchievementUnlock, ChatMessage, ChatPage, ChatReaction, DirectCallEvent, EventView, PollView, ReminderView, ThreadSummary, ThreadView } from "../api";
import { shouldNotify, type NotifyLevel } from "../notify/levels";
import { isDirectChannel } from "./direct";
import { parseThreadKey, threadKey } from "./threads";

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

/** Alguém escrevendo agora (aviso de tempo real que expira sozinho). */
export interface TypingUser {
  userId: string;
  name: string;
  until: number;
}

const TYPING_MS = 6000;
const NO_TYPING: readonly TypingUser[] = [];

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
  /** A mensagem que a busca pediu para abrir (o chat do canal rola até ela, carregando o histórico se preciso). */
  private jump: { channelId: string; messageId: number } | null = null;
  /** Os tópicos abertos neste navegador (chave de `threadKey`): os dados do tópico e a mensagem de origem. */
  private threadInfo = new Map<string, ThreadView>();
  /** Tópicos que foram apagados (a origem saiu): o painel aberto avisa e fecha. */
  private goneThreads = new Set<string>();
  /** As minhas escolhas em cada enquete (`canal:id`). O tempo real não traz o voto de ninguém (nas anônimas, nem de quem votou), então cada um guarda o seu. */
  private pollMine = new Map<string, string[]>();
  /** Lembretes que dispararam e ainda não foram dispensados (o cartão de aviso mostra estes). */
  private firedReminders: readonly ReminderView[] = [];
  private friendsListeners = new Set<() => void>();
  private callListeners = new Set<(event: DirectCallEvent) => void>();
  private unlockListeners = new Set<(unlock: AchievementUnlock) => void>();
  private selfId: string | null = null;
  private activeChannel: string | null = null;
  private connectionState: Connection = "connecting";
  private totalUnread = 0;
  /** Canais de constelações silenciadas: não contam não lidas. */
  private muted: ReadonlySet<string> = new Set();
  /** Chamado quando chega uma mensagem de outra pessoa que não está à vista (o app toca o som de notificação, se estiver ligado). */
  private levelOf: (channelId: string, groupId: string | null) => NotifyLevel = () => "all";
  /** A constelação de cada canal já visto (para recalcular o nível quando a pessoa muda as preferências). */
  private groupOf = new Map<string, string | null>();
  private typing = new Map<string, readonly TypingUser[]>();
  private typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private notifier: ((message: ChatMessage, mentioned: boolean) => void) | null = null;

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

  /** Quem quer saber de conquistas novas (o toast e o selo "Novo"). */
  onUnlockEvent = (listener: (unlock: AchievementUnlock) => void): (() => void) => {
    this.unlockListeners.add(listener);
    return () => this.unlockListeners.delete(listener);
  };

  signalUnlock(unlock: AchievementUnlock): void {
    for (const listener of [...this.unlockListeners]) listener(unlock);
  }

  signalCall(event: DirectCallEvent): void {
    for (const listener of [...this.callListeners]) listener(event);
  }

  /** Pede para a lista de amigos consultar o servidor de novo. */
  signalFriends(): void {
    for (const listener of [...this.friendsListeners]) listener();
  }

  getChannel = (channelId: string): ChannelChat => this.channels.get(channelId) ?? EMPTY;
  /** Os dados do tópico (null = ainda não carregou). Estável entre mudanças: serve ao useSyncExternalStore. */
  getThreadInfo = (key: string): ThreadView | null => this.threadInfo.get(key) ?? null;
  isThreadGone = (key: string): boolean => this.goneThreads.has(key);
  /** O id da mensagem que a busca quer abrir neste canal (null = nenhuma). Estável entre chamadas: serve ao useSyncExternalStore. */
  getJump = (channelId: string): number | null => (this.jump?.channelId === channelId ? this.jump.messageId : null);
  getUnread = (channelId: string): number => this.unread.get(channelId) ?? 0;
  getTotalUnread = (): number => this.totalUnread;
  getConnection = (): Connection => this.connectionState;
  /** Lembretes que dispararam e esperam o OK. Estável entre mudanças: serve ao useSyncExternalStore. */
  getFiredReminders = (): readonly ReminderView[] => this.firedReminders;

  /** Canais com mensagens carregadas (para recuperar o que passou quando a conexão volta). Os tópicos vêm em `loadedThreads`. */
  loadedChannels(): { channelId: string; lastId: number | null }[] {
    const result: { channelId: string; lastId: number | null }[] = [];
    for (const [channelId, chat] of this.channels) {
      if (chat.status !== "ready" || parseThreadKey(channelId)) continue;
      result.push({ channelId, lastId: chat.messages.length > 0 ? chat.messages[chat.messages.length - 1].id : null });
    }
    return result;
  }

  /** Tópicos com respostas carregadas (o mesmo, para recuperar o que passou). */
  loadedThreads(): { channelId: string; threadId: number; lastId: number | null }[] {
    const result: { channelId: string; threadId: number; lastId: number | null }[] = [];
    for (const [key, chat] of this.channels) {
      const parsed = parseThreadKey(key);
      if (!parsed || chat.status !== "ready") continue;
      result.push({ ...parsed, lastId: chat.messages.length > 0 ? chat.messages[chat.messages.length - 1].id : null });
    }
    return result;
  }

  /** Guarda os dados de um tópico recém-carregado (e limpa a marca de "apagado"). */
  setThreadInfo(thread: ThreadView): void {
    const key = threadKey(thread.channelId, thread.id);
    this.goneThreads.delete(key);
    this.threadInfo.set(key, thread);
    this.emit();
  }

  // ---- Escrita ----

  /** Pede para o chat de `channelId` rolar até a mensagem (vindo da busca). Vale uma vez: o chat chama `clearJump`. */
  requestJump(channelId: string, messageId: number): void {
    this.jump = { channelId, messageId };
    this.emit();
  }

  clearJump(): void {
    if (!this.jump) return;
    this.jump = null;
    this.emit();
  }

  /** Quem toca o som (e mostra o aviso do navegador) quando chega uma mensagem que deve avisar. */
  setNotifier(fn: ((message: ChatMessage, mentioned: boolean) => void) | null): void {
    this.notifier = fn;
  }

  /** Como descobrir o nível de aviso de um canal (veja lib/notify/levels.ts). */
  setLevelResolver(fn: (channelId: string, groupId: string | null) => NotifyLevel): void {
    this.levelOf = fn;
    // As contagens de agora já foram feitas com os níveis antigos; quem passou a "Nada" some da contagem.
    let changed = false;
    for (const [channelId, count] of [...this.unread]) {
      if (fn(channelId, this.groupOf.get(channelId) ?? null) !== "none") continue;
      this.unread.delete(channelId);
      this.totalUnread -= count;
      changed = true;
    }
    if (changed) this.emit();
  }

  getTyping = (channelId: string): readonly TypingUser[] => this.typing.get(channelId) ?? NO_TYPING;

  /** "Fulano está escrevendo...": dura poucos segundos e some sozinho. Eu mesmo nunca apareço. */
  setTyping(channelId: string, userId: string, name: string): void {
    if (userId === this.selfId) return;
    const now = Date.now();
    const rest = this.getTyping(channelId).filter((t) => t.userId !== userId && t.until > now);
    this.typing.set(channelId, [...rest, { userId, name, until: now + TYPING_MS }]);
    this.scheduleTypingPrune(channelId);
    this.emit();
  }

  private clearTyping(channelId: string, userId: string): void {
    const current = this.getTyping(channelId);
    if (!current.some((t) => t.userId === userId)) return;
    const rest = current.filter((t) => t.userId !== userId);
    if (rest.length > 0) this.typing.set(channelId, rest);
    else this.typing.delete(channelId);
  }

  private scheduleTypingPrune(channelId: string): void {
    clearTimeout(this.typingTimers.get(channelId));
    const list = this.getTyping(channelId);
    if (list.length === 0) return;
    const next = Math.min(...list.map((t) => t.until)) - Date.now();
    this.typingTimers.set(
      channelId,
      setTimeout(() => {
        const now = Date.now();
        const alive = this.getTyping(channelId).filter((t) => t.until > now);
        if (alive.length > 0) this.typing.set(channelId, alive);
        else this.typing.delete(channelId);
        this.scheduleTypingPrune(channelId);
        this.emit();
      }, Math.max(50, next + 20))
    );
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

  /** Zera as não lidas de todos os canais de uma vez. Devolve quantas mensagens saíram da conta. */
  markAllRead(): number {
    const cleared = this.totalUnread;
    if (this.unread.size === 0 && cleared === 0) return 0;
    this.unread.clear();
    this.totalUnread = 0;
    this.emit();
    return cleared;
  }

  beginLoad(channelId: string): void {
    this.set(channelId, { ...this.getChannel(channelId), status: "loading", error: null });
  }

  loadFailed(channelId: string, error: string): void {
    this.set(channelId, { ...this.getChannel(channelId), status: "error", error });
  }

  /** A primeira página (as mensagens mais recentes). */
  setHistory(channelId: string, rawPage: ChatPage): void {
    const page: ChatPage = { ...rawPage, messages: rawPage.messages.map((m) => this.withMine(m)) };
    const buffered = (this.pending.get(channelId) ?? []).map((m) => this.withMine(m));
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
    this.set(channelId, { ...chat, messages: merge(chat.messages, page.messages.map((m) => this.withMine(m))), hasMore: page.hasMore, loadingMore: false });
  }

  /** Mensagens mais novas que a última conhecida (recuperação depois de uma queda). */
  appendNewer(channelId: string, messages: ChatMessage[]): void {
    const chat = this.getChannel(channelId);
    const merged = merge(chat.messages, messages.map((m) => this.withMine(m)));
    if (merged !== chat.messages) this.set(channelId, { ...chat, messages: merged });
  }

  /** Uma mensagem nova (do tempo real, ou a que eu mesmo acabei de enviar). */
  receive(raw: ChatMessage): void {
    const message = this.withMine(raw);
    // Resposta de tópico: fica no "canal" do tópico, nunca na lista do canal.
    const channelId = message.threadId ? threadKey(message.channelId, message.threadId) : message.channelId;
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
    if (message.threadId) {
      // Resposta de tópico: não conta como não lida do canal (um tópico movimentado não pode inundar o contador); só avisa quem foi citado.
      const mentionedHere = (message.mentions ?? []).some((m) => m.id === this.selfId);
      if (!mine && mentionedHere && !(this.activeChannel === channelId && this.isVisible()) && shouldNotify(this.levelOf(message.channelId, message.groupId ?? null), true)) this.notifier?.(message, true);
      this.clearTyping(channelId, message.authorId);
      this.emit();
      return;
    }
    const seen = this.activeChannel === channelId && this.isVisible();
    // Quem acabou de mandar mensagem não está mais "escrevendo".
    this.clearTyping(channelId, message.authorId);
    const mentioned = (message.mentions ?? []).some((m) => m.id === this.selfId);
    this.groupOf.set(channelId, message.groupId ?? null);
    const notify = shouldNotify(this.levelOf(channelId, message.groupId ?? null), mentioned);
    if (isDirectChannel(channelId)) {
      // As não lidas das conversas diretas são contadas pelo servidor (valem também para o que chegou com o app fechado).
      this.signalFriends();
      if (!mine && !seen && notify) this.notifier?.(message, mentioned);
    } else if (!mine && !seen && !this.muted.has(channelId) && notify) {
      this.unread.set(channelId, (this.unread.get(channelId) ?? 0) + 1);
      this.totalUnread += 1;
      this.notifier?.(message, mentioned);
    }
    this.emit();
  }

  /** `threadId`: a mensagem apagada era resposta desse tópico. Sem ele, é do canal (e, se tinha tópico, o tópico some junto). */
  removeMessage(channelId: string, id: number, threadId?: number | null): void {
    if (isDirectChannel(channelId)) this.signalFriends();
    if (threadId) {
      const key = threadKey(channelId, threadId);
      const inThread = this.getChannel(key);
      if (inThread.messages.some((m) => m.id === id)) this.set(key, { ...inThread, messages: inThread.messages.filter((m) => m.id !== id) });
      return;
    }
    const gone = threadKey(channelId, id);
    if (this.threadInfo.has(gone) || this.channels.has(gone)) {
      this.threadInfo.delete(gone);
      this.channels.delete(gone);
      this.pending.delete(gone);
      this.goneThreads.add(gone);
      this.emit();
    }
    const chat = this.getChannel(channelId);
    if (!chat.messages.some((m) => m.id === id)) return;
    this.set(channelId, { ...chat, messages: chat.messages.filter((m) => m.id !== id) });
  }

  /** A mensagem foi editada ou fixada/desafixada (por qualquer pessoa): troca pela versão nova. */
  updateMessage(raw: ChatMessage): void {
    const message = this.withMine(raw);
    const { id } = message;
    const channelId = message.threadId ? threadKey(message.channelId, message.threadId) : message.channelId;
    // A origem de um tópico mudou (título, respostas, arquivado, reação...): o painel do tópico aberto acompanha.
    const patched = !!message.thread && !message.threadId && this.patchThreadParent(message);
    const chat = this.getChannel(channelId);
    const buffered = this.pending.get(channelId);
    const at = buffered?.findIndex((m) => m.id === id) ?? -1;
    if (buffered && at !== -1) this.pending.set(channelId, buffered.map((m, i) => (i === at ? message : m)));
    const index = chat.messages.findIndex((m) => m.id === id);
    if (index === -1) {
      if (patched) this.emit();
      return;
    }
    const messages = chat.messages.slice();
    messages[index] = message;
    this.set(channelId, { ...chat, messages });
    if (isDirectChannel(channelId)) this.signalFriends(); // a prévia da lista de conversas pode ser esta mensagem
  }

  /** A origem de um tópico chegou com o resumo novo: atualiza os dados do tópico aberto (se houver). */
  private patchThreadParent(parent: ChatMessage): boolean {
    const key = threadKey(parent.channelId, parent.id);
    const info = this.threadInfo.get(key);
    const summary: ThreadSummary | null | undefined = parent.thread;
    if (!info || !summary) return false;
    this.threadInfo.set(key, { ...info, ...summary, parent });
    return true;
  }

  /** As reações de uma mensagem mudaram (de qualquer pessoa): troca a lista inteira. `threadId`: a mensagem é resposta desse tópico. */
  setReactions(rawChannelId: string, id: number, reactions: ChatReaction[], threadId?: number | null): void {
    const channelId = threadId ? threadKey(rawChannelId, threadId) : rawChannelId;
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

  /** Põe na enquete da mensagem as minhas escolhas que o servidor não mandou (e guarda as que mandou). */
  private withMine(message: ChatMessage): ChatMessage {
    const poll = message.poll;
    if (!poll) return message;
    const key = `${message.channelId}:${message.id}`;
    if (poll.mine !== undefined) {
      this.pollMine.set(key, poll.mine);
      return message;
    }
    const known = this.pollMine.get(key);
    return known ? { ...message, poll: { ...poll, mine: known } } : message;
  }

  /**
   * Os votos de uma enquete mudaram. `mine` (quando vem, de uma resposta minha) vale; o evento de tempo real não o traz, então
   * ficam as escolhas que já tínhamos.
   */
  setPoll(rawChannelId: string, messageId: number, poll: PollView, mine?: string[]): void {
    const key = `${rawChannelId}:${messageId}`;
    if (mine !== undefined) this.pollMine.set(key, mine);
    const merged: PollView = { ...poll, ...(this.pollMine.has(key) ? { mine: this.pollMine.get(key) } : {}) };
    // A mensagem pode estar no canal ou (se a enquete foi criada dentro de um tópico) no "canal" do tópico.
    const holders = [rawChannelId, ...[...this.channels.keys()].filter((k) => parseThreadKey(k)?.channelId === rawChannelId)];
    let changed = false;
    for (const channelId of holders) {
      const chat = this.channels.get(channelId);
      const buffered = this.pending.get(channelId);
      const at = buffered?.findIndex((m) => m.id === messageId) ?? -1;
      if (buffered && at !== -1) this.pending.set(channelId, buffered.map((m, i) => (i === at ? { ...m, poll: merged } : m)));
      const index = chat?.messages.findIndex((m) => m.id === messageId) ?? -1;
      if (!chat || index === -1) continue;
      const messages = chat.messages.slice();
      messages[index] = { ...messages[index], poll: merged };
      this.channels.set(channelId, { ...chat, messages });
      changed = true;
    }
    if (changed) this.emit();
  }

  /** As respostas de um evento mudaram (ou ele foi cancelado). As respostas não são secretas: vêm todas no próprio evento. */
  setEvent(rawChannelId: string, messageId: number, event: EventView): void {
    const holders = [rawChannelId, ...[...this.channels.keys()].filter((k) => parseThreadKey(k)?.channelId === rawChannelId)];
    let changed = false;
    for (const channelId of holders) {
      const chat = this.channels.get(channelId);
      const buffered = this.pending.get(channelId);
      const at = buffered?.findIndex((m) => m.id === messageId) ?? -1;
      if (buffered && at !== -1) this.pending.set(channelId, buffered.map((m, i) => (i === at ? { ...m, event } : m)));
      const index = chat?.messages.findIndex((m) => m.id === messageId) ?? -1;
      if (!chat || index === -1) continue;
      const messages = chat.messages.slice();
      messages[index] = { ...messages[index], event };
      this.channels.set(channelId, { ...chat, messages });
      changed = true;
    }
    if (changed) this.emit();
  }

  /** Um lembrete venceu: entra na fila do cartão de aviso (o mesmo lembrete não entra duas vezes). */
  receiveReminder(reminder: ReminderView): void {
    if (this.firedReminders.some((r) => r.id === reminder.id && r.dueAt === reminder.dueAt)) return;
    this.firedReminders = [...this.firedReminders, reminder].slice(-10);
    this.emit();
  }

  dismissReminder(id: string): void {
    if (!this.firedReminders.some((r) => r.id === id)) return;
    this.firedReminders = this.firedReminders.filter((r) => r.id !== id);
    this.emit();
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
    this.threadInfo.clear();
    this.goneThreads.clear();
    this.pollMine.clear();
    this.firedReminders = [];
    this.typing.clear();
    for (const timer of this.typingTimers.values()) clearTimeout(timer);
    this.typingTimers.clear();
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
