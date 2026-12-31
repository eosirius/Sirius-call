import { useSyncExternalStore } from "react";

// A bolinha do botão @: há menção a você nas mensagens carregadas deste canal, mais nova que a última vez que você abriu a caixa
// de menções (só neste navegador). Chave com o prefixo de sempre.
const KEY = "discord-lite:mentions-seen";

/** Lê a hora guardada (ms); qualquer coisa que não seja um número válido, positivo e não futuro vira 0 (nunca abriu). */
export function parseSeenAt(raw: unknown, now: number = Date.now()): number {
  if (typeof raw !== "string" || !/^\d{1,15}$/.test(raw)) return 0;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value <= now + 60_000 ? value : 0;
}

interface MentionedMessage {
  createdAt: number;
  authorId: string;
  mentions?: { id: string }[] | null;
}

/** Alguma mensagem (de outra pessoa) menciona `selfId` e é mais nova que `seenAt`? */
export function hasNewMention(messages: readonly MentionedMessage[], selfId: string, seenAt: number): boolean {
  return messages.some((m) => m.authorId !== selfId && m.createdAt > seenAt && (m.mentions ?? []).some((x) => x.id === selfId));
}

/** Primeira vez neste navegador (nada guardado): conta como "visto agora", para menções antigas não acenderem a bolinha. */
export function initialSeenAt(raw: unknown, now: number = Date.now()): number {
  return raw === null || raw === undefined ? now : parseSeenAt(raw, now);
}

function load(): number {
  try {
    const raw = localStorage.getItem(KEY);
    const value = initialSeenAt(raw);
    if (raw === null) localStorage.setItem(KEY, String(value));
    return value;
  } catch {
    return Date.now();
  }
}

let current = load();
const listeners = new Set<() => void>();

export function mentionsSeenSnapshot(): number {
  return current;
}

/** Marca que a caixa de menções foi aberta agora. */
export function markMentionsSeen(now: number = Date.now()): void {
  current = now;
  try {
    localStorage.setItem(KEY, String(now));
  } catch {
    // Sem armazenamento: vale só nesta sessão.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMentionsSeen(): number {
  return useSyncExternalStore(subscribe, mentionsSeenSnapshot, mentionsSeenSnapshot);
}
