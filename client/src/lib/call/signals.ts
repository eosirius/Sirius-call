// Sinais leves entre as pessoas da chamada (mão levantada e reações), mandados pelo canal de dados do LiveKit.
// Nada passa pelo nosso servidor. Quem recebeu sabe de quem veio pela identidade da conexão (o LiveKit informa), nunca
// pelo conteúdo da mensagem; e só valem as formas conhecidas abaixo, com emojis da lista (o resto é descartado).

import { isBoardId } from "../soundboard/catalog";

export const SIGNAL_TOPIC = "sirius-call";

/** As reações da bandeja. Quem manda e quem recebe só aceita estas. */
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉", "👏", "😮"] as const;

export type Signal = { t: "hand"; on: boolean } | { t: "react"; emoji: string } | { t: "sound"; id: string };

const MAX_BYTES = 80;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function encodeSignal(signal: Signal): Uint8Array<ArrayBuffer> {
  return encoder.encode(JSON.stringify(signal));
}

/** Lê um sinal recebido. Devolve null para qualquer coisa que não seja exatamente uma forma conhecida. */
export function decodeSignal(bytes: Uint8Array): Signal | null {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(decoder.decode(bytes));
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const d = data as { t?: unknown; on?: unknown; emoji?: unknown; id?: unknown };
  if (d.t === "hand" && typeof d.on === "boolean") return { t: "hand", on: d.on };
  if (d.t === "react" && typeof d.emoji === "string" && (REACTION_EMOJIS as readonly string[]).includes(d.emoji)) return { t: "react", emoji: d.emoji };
  if (d.t === "sound" && isBoardId(d.id)) return { t: "sound", id: d.id };
  return null;
}
