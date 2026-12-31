/**
 * Marca de leitura por canal, só neste navegador: o id da última mensagem que a pessoa VIU (estava no fim da conversa com a
 * aba à vista). Serve para desenhar a linha "Novas mensagens" quando ela volta ao canal. O servidor não guarda leitura.
 */
import type { ChatMessage } from "../api";

const KEY = "discord-lite:read-marker:";
/** Quantos canais lembramos por conta neste navegador (os mais antigos saem primeiro). */
export const MAX_MARKERS = 300;

type Markers = Record<string, number>;

function read(userId: string): Markers {
  try {
    const raw = window.localStorage.getItem(KEY + userId);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
    const clean: Markers = {};
    for (const [channelId, id] of Object.entries(data as Record<string, unknown>)) {
      if (typeof id === "number" && Number.isSafeInteger(id) && id > 0) clean[channelId] = id;
    }
    return clean;
  } catch {
    return {};
  }
}

/** A última mensagem vista neste canal, ou null se a pessoa nunca o abriu aqui. */
export function getReadMarker(userId: string, channelId: string): number | null {
  return read(userId)[channelId] ?? null;
}

/** Guarda a marca. Só anda para frente (nunca volta para uma mensagem mais velha). Devolve a marca que ficou. */
export function setReadMarker(userId: string, channelId: string, messageId: number): number {
  const markers = read(userId);
  const current = markers[channelId] ?? 0;
  if (messageId <= current) return current;
  delete markers[channelId]; // reinsere no fim: é o mais recente
  markers[channelId] = messageId;
  const keys = Object.keys(markers);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_MARKERS))) delete markers[old];
  try {
    window.localStorage.setItem(KEY + userId, JSON.stringify(markers));
  } catch {
    // Sem espaço ou em modo privado: só não lembra.
  }
  return messageId;
}

/**
 * Antes de qual mensagem desenhar "Novas mensagens": a primeira de OUTRA pessoa mais nova que a marca. Null se nunca abriu o
 * canal (tudo seria "novo"), se não há nada novo ou se só eu escrevi depois. Mensagens minhas depois da marca não contam,
 * mas ficam abaixo da linha se vierem depois de uma de outra pessoa.
 */
export function unreadDividerId(messages: readonly Pick<ChatMessage, "id" | "authorId">[], marker: number | null, selfId: string): number | null {
  if (marker === null) return null;
  for (const m of messages) {
    if (m.id > marker && m.authorId !== selfId) return m.id;
  }
  return null;
}
