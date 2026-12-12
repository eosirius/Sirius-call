// Reações com emoji e respostas (reply) das mensagens: o formato guardado, a validação e o resumo da mensagem respondida.

import type { StoredMessage } from "./store.js";

/** Quem reagiu com um emoji, na ordem em que reagiu. */
export interface StoredReaction {
  emoji: string;
  users: string[];
}

export const REACTION_LIMITS = {
  /** Emojis diferentes numa mesma mensagem. */
  emojisPerMessage: 20,
  /** Pessoas por emoji (um servidor de amigos nunca chega perto). */
  usersPerEmoji: 100,
} as const;

// Um emoji: figura (com variações, tons de pele e junções), bandeira (dois indicadores regionais) ou tecla (1️⃣, #️⃣).
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3)(?:[\u200D\uFE0F\u{1F3FB}-\u{1F3FF}\u20E3\u{E0020}-\u{E007F}]|\p{Extended_Pictographic}|\p{Regional_Indicator})*$/u;

/** O emoji da reação, ou null se o texto não é um emoji (letras, HTML, texto longo...). */
export function parseReactionEmoji(input: unknown): string | null {
  if (typeof input !== "string" || input.length === 0 || input.length > 32) return null;
  return EMOJI.test(input) ? input : null;
}

export type ReplyKind = "text" | "photo" | "video" | "sticker";

/** O resumo da mensagem respondida, guardado na resposta (a original pode sair do histórico ou ser apagada). */
export interface MessageReply {
  id: number;
  authorId: string;
  /** O nome na hora da resposta; o app mostra o atual (chat.ts). */
  authorName: string;
  /** Começo do texto (ou da legenda). Vazio quando a original é só mídia ou figurinha. */
  preview: string;
  kind: ReplyKind;
}

const PREVIEW_CHARS = 100;

export function replyOf(target: StoredMessage): MessageReply {
  const oneLine = target.body.replace(/\s+/g, " ").trim();
  const kind: ReplyKind = target.sticker ? "sticker" : target.attachment ? (target.attachment.kind === "video" ? "video" : "photo") : "text";
  return {
    id: target.id,
    authorId: target.authorId,
    authorName: target.authorName,
    preview: oneLine.length > PREVIEW_CHARS ? `${oneLine.slice(0, PREVIEW_CHARS - 1)}…` : oneLine,
    kind,
  };
}

export function isReply(value: unknown): value is MessageReply {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "number" &&
    typeof v.authorId === "string" &&
    typeof v.authorName === "string" &&
    typeof v.preview === "string" &&
    (v.kind === "text" || v.kind === "photo" || v.kind === "video" || v.kind === "sticker")
  );
}

export function isReactionList(value: unknown): value is StoredReaction[] {
  return (
    Array.isArray(value) &&
    value.every((r) => r && typeof r === "object" && typeof (r as StoredReaction).emoji === "string" && Array.isArray((r as StoredReaction).users) && (r as StoredReaction).users.every((u) => typeof u === "string"))
  );
}

export type ReactResult = { ok: true; message: StoredMessage } | { ok: false; reason: "not-found" | "limit" };

/** Soma ou tira a reação de `userId` na lista (a mesma regra nos dois armazenamentos). Devolve null se estourou o limite de emojis. */
export function applyReaction(list: StoredReaction[], emoji: string, userId: string, on: boolean): StoredReaction[] | null {
  const next = list.map((r) => ({ emoji: r.emoji, users: [...r.users] }));
  const index = next.findIndex((r) => r.emoji === emoji);
  if (on) {
    if (index === -1) {
      if (next.length >= REACTION_LIMITS.emojisPerMessage) return null;
      next.push({ emoji, users: [userId] });
    } else if (!next[index].users.includes(userId) && next[index].users.length < REACTION_LIMITS.usersPerEmoji) {
      next[index].users.push(userId);
    }
  } else if (index !== -1) {
    next[index].users = next[index].users.filter((u) => u !== userId);
    if (next[index].users.length === 0) next.splice(index, 1);
  }
  return next;
}
