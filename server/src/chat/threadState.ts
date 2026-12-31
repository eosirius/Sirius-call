// Tópicos (threads): as regras que não dependem do banco (limites, título, arquivamento por tempo). As operações ficam em threads.ts.

import type { ThreadMeta } from "./store.js";

export const THREAD_LIMITS = {
  titleMax: 60,
  /** Sem resposta por este tempo, o tópico vira "arquivado" (só leitura) sozinho. */
  autoArchiveMs: 24 * 60 * 60 * 1000,
} as const;

/** O resumo do tópico que vai na mensagem de origem (e o app usa para mostrar "N respostas" e o cadeado de arquivado). */
export interface ThreadSummary {
  title: string;
  replies: number;
  lastAt: number;
  /** Arquivado à mão ou por tempo. Quem tem permissão ainda lê; ninguém responde até reabrir. */
  archived: boolean;
  /** Quando o tópico se arquiva sozinho se ninguém responder (null = já foi arquivado à mão). */
  archiveAt: number | null;
}

export function summarizeThread(meta: ThreadMeta, now: number = Date.now()): ThreadSummary {
  const manual = meta.archivedAt !== null;
  const expires = meta.lastAt + THREAD_LIMITS.autoArchiveMs;
  return { title: meta.title, replies: meta.replies, lastAt: meta.lastAt, archived: manual || now >= expires, archiveAt: manual ? null : expires };
}

// Caracteres de controle e quebras de linha não cabem num título.
const TITLE_JUNK = /[\u0000-\u001F\u007F]+/g;

function cleanTitle(text: string): string {
  const oneLine = text.replace(TITLE_JUNK, " ").replace(/\s+/g, " ").trim();
  return oneLine.length > THREAD_LIMITS.titleMax ? `${oneLine.slice(0, THREAD_LIMITS.titleMax - 1).trimEnd()}…` : oneLine;
}

/** O título digitado (sem lixo, até 60 letras). Vazio ou ausente: começo do texto da mensagem de origem, ou "Tópico". */
export function threadTitle(input: unknown, fallbackBody: string): string {
  if (typeof input === "string" && cleanTitle(input)) return cleanTitle(input);
  return cleanTitle(fallbackBody) || "Tópico";
}

/** O título que a pessoa digitou ao renomear (vazio não vale). */
export function renamedTitle(input: unknown): string | null {
  return typeof input === "string" && cleanTitle(input) ? cleanTitle(input) : null;
}
