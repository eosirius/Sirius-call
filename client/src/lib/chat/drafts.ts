/**
 * Rascunhos do chat, só neste navegador: o que a pessoa começou a escrever num canal (ou DM, ou tópico) e não enviou fica
 * guardado, para não perder o texto ao trocar de canal ou recarregar. Por conta e por conversa; os mais antigos saem primeiro.
 */

const KEY = "discord-lite:drafts:";
/** Quantas conversas com rascunho lembramos por conta. */
export const MAX_DRAFTS = 40;
/** Tamanho máximo guardado (o chat aceita 2000 caracteres). */
export const MAX_DRAFT_CHARS = 2000;

type Drafts = Record<string, string>;

function read(userId: string): Drafts {
  try {
    const raw = window.localStorage.getItem(KEY + userId);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null || Array.isArray(data)) return {};
    const clean: Drafts = {};
    for (const [conversation, text] of Object.entries(data as Record<string, unknown>)) {
      if (typeof text === "string" && text.trim() !== "") clean[conversation] = text.slice(0, MAX_DRAFT_CHARS);
    }
    return clean;
  } catch {
    return {};
  }
}

export function loadDraft(userId: string, conversation: string): string {
  return read(userId)[conversation] ?? "";
}

/** Guarda (ou apaga, se só tem espaço) o rascunho da conversa. */
export function saveDraft(userId: string, conversation: string, text: string): void {
  const drafts = read(userId);
  if (text.trim() === "") {
    if (!(conversation in drafts)) return;
    delete drafts[conversation];
  } else {
    delete drafts[conversation]; // reinsere no fim: é o mais recente
    drafts[conversation] = text.slice(0, MAX_DRAFT_CHARS);
    const keys = Object.keys(drafts);
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_DRAFTS))) delete drafts[old];
  }
  try {
    if (Object.keys(drafts).length === 0) window.localStorage.removeItem(KEY + userId);
    else window.localStorage.setItem(KEY + userId, JSON.stringify(drafts));
  } catch {
    // Sem espaço ou em modo privado: o rascunho só não sobrevive.
  }
}
