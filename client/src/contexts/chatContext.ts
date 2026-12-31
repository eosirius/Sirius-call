import { createContext } from "react";
import type { ReminderCommandResponse, UploadOptions } from "../lib/api";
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
  /**
   * Envia uma mensagem. Lança erro com a mensagem do servidor se falhar. Devolve a resposta do servidor quando o texto era um
   * comando pessoal ("/lembrar ..."): ele não vira mensagem do canal; a tela mostra o aviso, a lista ou o cancelamento.
   */
  send: (channelId: string, body: string, replyTo?: number) => Promise<ReminderCommandResponse | null>;
  /** Envia uma figurinha ("s:rigel.oi", "r:voz-1h"). */
  sendSticker: (channelId: string, sticker: string, replyTo?: number) => Promise<void>;
  /** Envia uma foto ou vídeo (com legenda opcional). */
  sendMedia: (channelId: string, file: Blob, options?: UploadOptions) => Promise<void>;
  remove: (channelId: string, messageId: number) => Promise<void>;
  /** Edita o texto de uma mensagem sua. */
  edit: (channelId: string, messageId: number, body: string) => Promise<void>;
  /** Fixa (on) ou desafixa uma mensagem. */
  pin: (channelId: string, messageId: number, on: boolean) => Promise<void>;
  /** Reage (on) ou tira a reação (off) com um emoji. Atualiza na hora e desfaz se o servidor recusar. */
  react: (channelId: string, messageId: number, emoji: string, on: boolean) => Promise<void>;
}

export const ChatContext = createContext<ChatContextValue | null>(null);
