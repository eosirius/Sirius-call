import { createContext } from "react";
import type { UploadOptions } from "../lib/api";
import type { ChatStore } from "../lib/chat/store";

export interface ChatContextValue {
  store: ChatStore;
  /** O canal cujo chat está aberto na tela (null = nenhum). */
  openChannelId: string | null;
  openChat: (channelId: string) => void;
  closeChat: () => void;
  /** Carrega as mensagens mais recentes do canal, se ainda não carregou. */
  ensureLoaded: (channelId: string) => void;
  /** Carrega o histórico mais antigo. */
  loadMore: (channelId: string) => Promise<void>;
  /** Envia uma mensagem. Lança erro com a mensagem do servidor se falhar. */
  send: (channelId: string, body: string) => Promise<void>;
  /** Envia uma figurinha ("s:rigel.oi", "r:voz-1h"). */
  sendSticker: (channelId: string, sticker: string) => Promise<void>;
  /** Envia uma foto ou vídeo (com legenda opcional). */
  sendMedia: (channelId: string, file: Blob, options?: UploadOptions) => Promise<void>;
  remove: (channelId: string, messageId: number) => Promise<void>;
}

export const ChatContext = createContext<ChatContextValue | null>(null);
