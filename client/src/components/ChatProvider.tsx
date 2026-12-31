import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChatContext, type ChatContextValue } from "../contexts/chatContext";
import { deleteChatMessage, editChatMessage, fetchChatMessages, fetchThreadMessages, fetchNotifications, pinChatMessage, sendChatMessage, sendChatSticker, setChatReaction, uploadChatMedia, type AuthUser, type ChatMessage, type ChatReaction, type ReminderView, type UploadOptions } from "../lib/api";
import { ANDROID_OPEN_CHANNEL_EVENT } from "../lib/android";
import { getTauriBridge } from "../lib/desktop";
import { ChatStore } from "../lib/chat/store";
import { refreshSoundUnlocks } from "../lib/soundboard/unlocks";
import { isDirectChannel } from "../lib/chat/direct";
import { parseThreadKey, threadKey } from "../lib/chat/threads";
import { readMessageLink, stripMessageLink } from "../lib/chat/messageLink";
import { clearCallPings, receiveCallPing, useCallPings } from "../lib/call/pings";
import { levelFor } from "../lib/notify/levels";
import { getNotifyPrefs, onNotifyPrefsChange, resetNotifyPrefs, setNotifyPrefs } from "../lib/notify/prefsStore";
import { runChatStream } from "../lib/chat/stream";
import { watchNativePush } from "../lib/push/subscribe";
import { isDoNotDisturb } from "../lib/presence/self";
import { playSound } from "../lib/sounds/engine";
import { addNotification, setNotificationOwner } from "../lib/notifications/center";

const PAGE_SIZE = 50;

// O cartão de lembrete só é baixado na primeira vez que um lembrete dispara.
const ReminderAlerts = lazy(() => import("./chat/ReminderAlerts"));
// O convite "fulano te chamou para #canal" também só é baixado quando o primeiro chega.
const CallPingAlerts = lazy(() => import("./call/CallPingAlerts"));

/** A mesma conta do servidor, para mostrar a reação antes de ele responder. */
function applyLocalReaction(list: ChatReaction[], emoji: string, userId: string, on: boolean): ChatReaction[] {
  const next = list.map((r) => ({ emoji: r.emoji, users: [...r.users] }));
  const found = next.find((r) => r.emoji === emoji);
  if (on) {
    if (!found) next.push({ emoji, users: [userId] });
    else if (!found.users.includes(userId)) found.users.push(userId);
    return next;
  }
  return next.map((r) => (r.emoji === emoji ? { emoji, users: r.users.filter((u) => u !== userId) } : r)).filter((r) => r.users.length > 0);
}

/** Depois de uma queda de conexão, busca o que foi dito enquanto estávamos fora. */
async function catchUp(store: ChatStore): Promise<void> {
  for (const { channelId, threadId, lastId } of store.loadedThreads()) {
    try {
      if (lastId === null) {
        const page = await fetchThreadMessages(channelId, threadId, { limit: PAGE_SIZE });
        store.setThreadInfo(page.thread);
        store.setHistory(threadKey(channelId, threadId), page);
        continue;
      }
      let after = lastId;
      for (let pages = 0; pages < 5; pages++) {
        const page = await fetchThreadMessages(channelId, threadId, { after, limit: 100 });
        store.setThreadInfo(page.thread);
        if (page.messages.length === 0) break;
        store.appendNewer(threadKey(channelId, threadId), page.messages);
        after = page.messages[page.messages.length - 1].id;
        if (!page.hasMore) break;
      }
    } catch {
      // Sem rede, ou o tópico foi apagado: tentamos de novo na próxima reconexão.
    }
  }
  for (const { channelId, lastId } of store.loadedChannels()) {
    try {
      if (lastId === null) {
        store.setHistory(channelId, await fetchChatMessages(channelId, { limit: PAGE_SIZE }));
        continue;
      }
      let after = lastId;
      for (let pages = 0; pages < 5; pages++) {
        const page = await fetchChatMessages(channelId, { after, limit: 100 });
        if (page.messages.length === 0) break;
        store.appendNewer(channelId, page.messages);
        after = page.messages[page.messages.length - 1].id;
        if (!page.hasMore) break;
      }
    } catch {
      // Sem rede agora: tentamos de novo na próxima reconexão.
    }
  }
}

/** Texto curto do aviso nativo: o começo da mensagem, ou o tipo dela quando não tem texto. */
function notificationBody(message: ChatMessage): string {
  const text = message.body.trim();
  if (text) return text.length > 140 ? `${text.slice(0, 137)}…` : text;
  if (message.attachment) return "Enviou uma mídia";
  if (message.sticker) return "Enviou uma figurinha";
  return "Nova mensagem";
}

/**
 * Um lembrete venceu com o app aberto: som (lembrete foi pedido por você, então toca mesmo com o som de notificação desligado e em
 * "Não perturbar"; só o pacote de sons "Nenhum" e o volume 0 o calam), registro na Central de notificações e, no app de computador
 * com a janela escondida ou sem foco, aviso do sistema. O cartão na tela vem da fila do `store`.
 */
function announceReminder(reminder: ReminderView): void {
  playSound("notify", { force: true });
  const title = reminder.kind === "event" ? "📅 Evento" : reminder.late ? "⏰ Lembrete (atrasado)" : "⏰ Lembrete";
  addNotification({
    kind: "reminder",
    title,
    body: reminder.text,
    channelId: reminder.channelId || undefined,
    dedupeKey: `reminder:${reminder.id}:${reminder.dueAt}`,
  });
  const bridge = getTauriBridge();
  if (bridge && !(document.visibilityState === "visible" && document.hasFocus())) void bridge.notify(title, reminder.text, reminder.channelId);
}

/** Aviso nativo do app Tauri. Só quando a pessoa não está olhando para o app; no navegador e no Electron não faz nada. */
function notifyDesktop(message: ChatMessage, mentioned: boolean): void {
  const bridge = getTauriBridge();
  if (!bridge || isDoNotDisturb()) return;
  const watching = document.visibilityState === "visible" && document.hasFocus();
  if (watching) return;
  const title = mentioned ? `${message.authorName} mencionou você` : message.authorName;
  void bridge.notify(title, notificationBody(message), message.channelId);
}

/** Guarda as conversas dos canais, mantém a conexão de tempo real aberta e diz qual chat está na tela. */
export default function ChatProvider({ user, children }: { user: AuthUser; children: ReactNode }) {
  const store = useMemo(() => new ChatStore(), []);
  const [openChannelId, setOpenChannelId] = useState<string | null>(null);
  const hasFiredReminders = useSyncExternalStore(store.subscribe, () => store.getFiredReminders().length > 0);
  const hasCallPings = useCallPings().length > 0;

  useEffect(() => {
    store.setSelf(user.id);
  }, [store, user.id]);

  // A Central de notificações guarda o histórico por conta, neste navegador.
  useEffect(() => {
    setNotificationOwner(user.id);
    return () => {
      setNotificationOwner(null);
      clearCallPings(); // ao sair da conta, nenhum convite fica para a próxima pessoa
    };
  }, [user.id]);

  // Som de notificação (só toca se a pessoa ligou em Configurações → Sons). No app desktop (Tauri), com a janela
  // escondida ou sem foco, também sai um aviso nativo do sistema; é o `store` que já decidiu, pelo nível de aviso, que vale avisar.
  useEffect(() => {
    store.setNotifier((message, mentioned) => {
      playSound("notify");
      notifyDesktop(message, mentioned);
      // O histórico da Central de notificações guarda tudo que avisou, mesmo em "Não perturbar".
      const direct = isDirectChannel(message.channelId);
      addNotification({
        kind: mentioned ? "mention" : direct ? "dm" : "message",
        title: mentioned ? `${message.authorName} mencionou você` : message.authorName,
        body: notificationBody(message),
        channelId: message.channelId,
        groupId: message.groupId ?? undefined,
        at: message.createdAt,
        dedupeKey: `msg:${message.channelId}:${message.id}`,
      });
    });
    return () => store.setNotifier(null);
  }, [store]);

  // Níveis de aviso (por constelação, canal e conversas diretas): vêm da conta e valem para o som e a contagem de não lidas.
  // Convidado não tem preferências (usa o padrão: avisa tudo).
  useEffect(() => {
    store.setLevelResolver((channelId, groupId) =>
      levelFor(getNotifyPrefs(), channelId, isDirectChannel(channelId), () => groupId ?? undefined)
    );
    const off = onNotifyPrefsChange(() =>
      store.setLevelResolver((channelId, groupId) => levelFor(getNotifyPrefs(), channelId, isDirectChannel(channelId), () => groupId ?? undefined))
    );
    if (user.kind === "user") {
      fetchNotifications()
        .then((info) => setNotifyPrefs(info.prefs))
        .catch(() => undefined); // sem rede agora: vale o padrão até a próxima vez
    }
    return () => {
      off();
      resetNotifyPrefs();
    };
  }, [store, user.kind]);

  // Clicar num aviso (com o app fechado ou em segundo plano) abre o canal dele: o service worker manda o canal por mensagem,
  // ou, se o app estava fechado, pela URL (?canal=).
  useEffect(() => {
    const fromUrl = readMessageLink(window.location.search);
    if (fromUrl) {
      setOpenChannelId(fromUrl.channelId);
      // Link de mensagem (?canal=...&msg=...): depois de abrir o canal, rola até ela.
      if (fromUrl.messageId !== null) store.requestJump(fromUrl.channelId, fromUrl.messageId);
      window.history.replaceState(null, "", `${window.location.pathname}${stripMessageLink(window.location.search)}${window.location.hash}`);
    }
    // App Android: tocar num aviso com o app já aberto chega como evento da ponte.
    const onAndroidOpen = (event: Event) => {
      const channelId = (event as CustomEvent<{ channelId?: unknown }>).detail?.channelId;
      if (typeof channelId === "string" && channelId) setOpenChannelId(channelId);
    };
    window.addEventListener(ANDROID_OPEN_CHANNEL_EVENT, onAndroidOpen);
    if (!("serviceWorker" in navigator)) return () => window.removeEventListener(ANDROID_OPEN_CHANNEL_EVENT, onAndroidOpen);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; channelId?: unknown } | null;
      if (data && data.type === "open-channel" && typeof data.channelId === "string") setOpenChannelId(data.channelId);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener(ANDROID_OPEN_CHANNEL_EVENT, onAndroidOpen);
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [store]);

  // App Android com aviso ligado: mantém o token do FCM em dia (o Firebase o renova de vez em quando).
  useEffect(() => (user.kind === "user" ? watchNativePush() : undefined), [user.kind]);

  // Conexão de tempo real: abre ao entrar no app, reconecta sozinha, fecha ao sair.
  useEffect(() => {
    const controller = new AbortController();
    void runChatStream(
      {
        onReady: () => {
          store.setConnection("online");
          void catchUp(store);
        },
        onMessage: (message) => store.receive(message),
        onRemoved: (channelId, id, threadId) => store.removeMessage(channelId, id, threadId),
        onUpdated: (message) => store.updateMessage(message),
        onTyping: (channelId, userId, name) => store.setTyping(channelId, userId, name),
        onReaction: (channelId, id, reactions, threadId) => store.setReactions(channelId, id, reactions, threadId),
        onFriends: () => store.signalFriends(),
        onCall: (event) => store.signalCall(event),
        onUnlock: (unlock) => {
          store.signalUnlock(unlock);
          // Conquista de som: a bandeja da chamada já abre o som novo, sem precisar recarregar.
          if (unlock.rewards.some((r) => r.type === "sound")) void refreshSoundUnlocks(true);
        },
        onPoll: (channelId, messageId, poll) => store.setPoll(channelId, messageId, poll),
        onEvent: (channelId, messageId, event) => store.setEvent(channelId, messageId, event),
        onReminder: (reminder) => {
          store.receiveReminder(reminder);
          announceReminder(reminder);
        },
        onCallPing: (ping) => {
          receiveCallPing(ping);
          playSound("notify"); // respeita Não perturbar, Horário silencioso e a chave do som de aviso
        },
        onDisconnected: () => store.setConnection("offline"),
      },
      controller.signal
    );
    return () => {
      controller.abort();
      store.reset();
    };
  }, [store]);

  // Voltar para a aba (ou para a janela) conta como ler o chat que está aberto.
  useEffect(() => {
    const refresh = () => store.refreshVisibility();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [store]);

  const ensureLoaded = useCallback(
    (channelId: string) => {
      const status = store.getChannel(channelId).status;
      if (status === "loading" || status === "ready") return;
      store.beginLoad(channelId);
      // A chave de um tópico (lib/chat/threads.ts) carrega as respostas dele, não as do canal.
      const thread = parseThreadKey(channelId);
      (thread
        ? fetchThreadMessages(thread.channelId, thread.threadId, { limit: PAGE_SIZE }).then((page) => {
            store.setThreadInfo(page.thread);
            return page;
          })
        : fetchChatMessages(channelId, { limit: PAGE_SIZE })
      )
        .then((page) => store.setHistory(channelId, page))
        .catch((err: unknown) => store.loadFailed(channelId, err instanceof Error ? err.message : "Não foi possível carregar as mensagens."));
    },
    [store]
  );

  const loadMore = useCallback(
    async (channelId: string) => {
      const chat = store.getChannel(channelId);
      if (!chat.hasMore || chat.loadingMore || chat.messages.length === 0) return;
      store.beginLoadMore(channelId);
      try {
        const thread = parseThreadKey(channelId);
        store.prependHistory(
          channelId,
          thread
            ? await fetchThreadMessages(thread.channelId, thread.threadId, { before: chat.messages[0].id, limit: PAGE_SIZE })
            : await fetchChatMessages(channelId, { before: chat.messages[0].id, limit: PAGE_SIZE })
        );
      } catch (err) {
        store.loadMoreFailed(channelId, err instanceof Error ? err.message : "Não foi possível carregar o histórico.");
      }
    },
    [store]
  );

  const send = useCallback(
    async (channelId: string, body: string, replyTo?: number) => {
      const thread = parseThreadKey(channelId);
      const result = thread ? await sendChatMessage(thread.channelId, body, replyTo, thread.threadId) : await sendChatMessage(channelId, body, replyTo);
      if (result.kind === "command") return result.command;
      store.receive(result.message);
      return null;
    },
    [store]
  );

  const sendSticker = useCallback(
    async (channelId: string, sticker: string, replyTo?: number) => {
      const thread = parseThreadKey(channelId);
      store.receive(thread ? await sendChatSticker(thread.channelId, sticker, replyTo, thread.threadId) : await sendChatSticker(channelId, sticker, replyTo));
    },
    [store]
  );

  const sendMedia = useCallback(
    async (channelId: string, file: Blob, options?: UploadOptions) => {
      const thread = parseThreadKey(channelId);
      store.receive(thread ? await uploadChatMedia(thread.channelId, file, { ...options, threadId: thread.threadId }) : await uploadChatMedia(channelId, file, options));
    },
    [store]
  );

  const remove = useCallback(
    async (channelId: string, messageId: number) => {
      const thread = parseThreadKey(channelId);
      await deleteChatMessage(thread ? thread.channelId : channelId, messageId);
      if (thread) store.removeMessage(thread.channelId, messageId, thread.threadId);
      else store.removeMessage(channelId, messageId);
    },
    [store]
  );

  const edit = useCallback(
    async (channelId: string, messageId: number, body: string) => {
      store.updateMessage(await editChatMessage(parseThreadKey(channelId)?.channelId ?? channelId, messageId, body));
    },
    [store]
  );

  const pin = useCallback(
    async (channelId: string, messageId: number, on: boolean) => {
      store.updateMessage(await pinChatMessage(channelId, messageId, on));
    },
    [store]
  );

  const react = useCallback(
    async (channelId: string, messageId: number, emoji: string, on: boolean) => {
      const self = user.id;
      const thread = parseThreadKey(channelId);
      const realChannel = thread ? thread.channelId : channelId;
      const threadId = thread?.threadId ?? null;
      const message = store.getChannel(channelId).messages.find((m) => m.id === messageId);
      if (!message) return;
      const before = message.reactions ?? [];
      // Otimista: aparece na hora; o servidor manda a lista certa (resposta e tempo real).
      const optimistic = applyLocalReaction(before, emoji, self, on);
      store.setReactions(realChannel, messageId, optimistic, threadId);
      try {
        store.setReactions(realChannel, messageId, await setChatReaction(realChannel, messageId, emoji, on), threadId);
      } catch (err) {
        store.setReactions(realChannel, messageId, before, threadId);
        throw err;
      }
    },
    [store, user.id]
  );

  const value = useMemo<ChatContextValue>(
    () => ({
      store,
      openChannelId,
      openChat: setOpenChannelId,
      closeChat: () => setOpenChannelId(null),
      ensureLoaded,
      loadMore,
      send,
      sendSticker,
      sendMedia,
      remove,
      edit,
      pin,
      react,
    }),
    [store, openChannelId, ensureLoaded, loadMore, send, sendSticker, sendMedia, remove, edit, pin, react]
  );

  return (
    <ChatContext.Provider value={value}>
      {children}
      {hasFiredReminders && (
        <Suspense fallback={null}>
          <ReminderAlerts />
        </Suspense>
      )}
      {hasCallPings && (
        <Suspense fallback={null}>
          <CallPingAlerts />
        </Suspense>
      )}
    </ChatContext.Provider>
  );
}
