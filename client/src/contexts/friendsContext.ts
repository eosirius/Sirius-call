import { createContext } from "react";
import type { Friend, FriendsOverview, Presence } from "../lib/api";

export interface FriendsContextValue {
  /** Só contas têm amigos. */
  enabled: boolean;
  /** null enquanto a primeira consulta não terminou (ou para convidado). */
  overview: FriendsOverview | null;
  /** Consulta de novo agora. */
  refresh: () => Promise<void>;
  /** Pede amizade. Devolve "accepted" se a pessoa já tinha pedido a você. Lança erro com a mensagem do servidor. */
  request: (target: { username: string } | { userId: string }) => Promise<"pending" | "accepted">;
  accept: (userId: string) => Promise<void>;
  /** Desfaz a amizade, recusa o pedido recebido ou cancela o enviado. */
  remove: (userId: string) => Promise<void>;
  block: (userId: string) => Promise<void>;
  unblock: (userId: string) => Promise<void>;
  /** Troca o modo de status (`minutes`: por quanto tempo; sem ele vale até eu mudar). */
  setPresence: (presence: Presence, minutes?: number) => Promise<void>;
  /** Ausente automático: "away" = fiquei parado, "back" = voltei. O servidor só muda um Disponível (away) ou um Ausente automático (back). */
  autoAway: (kind: "away" | "back") => Promise<void>;
  /** Define (ou apaga, com texto e emoji vazios) o status personalizado. */
  setCustomStatus: (text: string, emoji: string | null, minutes?: number) => Promise<void>;
  /** Abri a conversa com este amigo: zera as não lidas (aqui e no servidor). */
  markRead: (userId: string) => Promise<void>;
  /** Aceita (ou recusa) a solicitação de mensagem de quem não é amigo. */
  answerMessageRequest: (userId: string, accept: boolean) => Promise<void>;
  /** O amigo de uma conversa direta (pela id da conversa), se ainda é amigo. */
  friendOfChannel: (channelId: string) => Friend | null;
}

export const FriendsContext = createContext<FriendsContextValue | null>(null);
