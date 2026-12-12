import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChatContext, type ChatContextValue } from "../contexts/chatContext";
import { deleteChatMessage, fetchChatMessages, sendChatMessage, sendChatSticker, uploadChatMedia, type AuthUser, type UploadOptions } from "../lib/api";
import { ChatStore } from "../lib/chat/store";
import { runChatStream } from "../lib/chat/stream";

const PAGE_SIZE = 50;

/** Depois de uma queda de conexão, busca o que foi dito enquanto estávamos fora. */
async function catchUp(store: ChatStore): Promise<void> {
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

/** Guarda as conversas dos canais, mantém a conexão de tempo real aberta e diz qual chat está na tela. */
export default function ChatProvider({ user, children }: { user: AuthUser; children: ReactNode }) {
  const store = useMemo(() => new ChatStore(), []);
  const [openChannelId, setOpenChannelId] = useState<string | null>(null);

  useEffect(() => {
    store.setSelf(user.id);
  }, [store, user.id]);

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
        onRemoved: (channelId, id) => store.removeMessage(channelId, id),
        onFriends: () => store.signalFriends(),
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
      fetchChatMessages(channelId, { limit: PAGE_SIZE })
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
        store.prependHistory(channelId, await fetchChatMessages(channelId, { before: chat.messages[0].id, limit: PAGE_SIZE }));
      } catch (err) {
        store.loadMoreFailed(channelId, err instanceof Error ? err.message : "Não foi possível carregar o histórico.");
      }
    },
    [store]
  );

  const send = useCallback(
    async (channelId: string, body: string) => {
      store.receive(await sendChatMessage(channelId, body));
    },
    [store]
  );

  const sendSticker = useCallback(
    async (channelId: string, sticker: string) => {
      store.receive(await sendChatSticker(channelId, sticker));
    },
    [store]
  );

  const sendMedia = useCallback(
    async (channelId: string, file: Blob, options?: UploadOptions) => {
      store.receive(await uploadChatMedia(channelId, file, options));
    },
    [store]
  );

  const remove = useCallback(
    async (channelId: string, messageId: number) => {
      await deleteChatMessage(channelId, messageId);
      store.removeMessage(channelId, messageId);
    },
    [store]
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
    }),
    [store, openChannelId, ensureLoaded, loadMore, send, sendSticker, sendMedia, remove]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
