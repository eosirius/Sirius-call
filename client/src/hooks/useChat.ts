import { useContext, useSyncExternalStore } from "react";
import { ChatContext, type ChatContextValue } from "../contexts/chatContext";
import type { ThreadView } from "../lib/api";
import type { ChannelChat, Connection, TypingUser } from "../lib/chat/store";

export function useChat(): ChatContextValue {
  const value = useContext(ChatContext);
  if (!value) throw new Error("useChat precisa estar dentro de <ChatProvider>.");
  return value;
}

/** As mensagens de um canal (e se estão carregando). Redesenha quando mudam. */
export function useChannelChat(channelId: string): ChannelChat {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, () => store.getChannel(channelId));
}

/** A mensagem que a busca quer abrir neste canal (null = nenhuma). */
export function useJumpRequest(channelId: string): number | null {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, () => store.getJump(channelId));
}

/** Os dados de um tópico aberto (null = ainda carregando). A chave vem de `threadKey` (lib/chat/threads.ts). */
export function useThreadInfo(key: string): ThreadView | null {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, () => store.getThreadInfo(key));
}

/** O tópico foi apagado (a mensagem de origem saiu)? */
export function useThreadGone(key: string): boolean {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, () => store.isThreadGone(key));
}

/** Mensagens não lidas de um canal. */
export function useUnread(channelId: string): number {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, () => store.getUnread(channelId));
}

export function useTotalUnread(): number {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, store.getTotalUnread);
}

export function useChatConnection(): Connection {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, store.getConnection);
}

/** Quem está escrevendo neste canal agora (sem mim). */
export function useTyping(channelId: string): readonly TypingUser[] {
  const { store } = useChat();
  return useSyncExternalStore(store.subscribe, () => store.getTyping(channelId));
}
