/** Caixa de menções: o que cada item mostra e para onde ele leva. Puro, sem React. */

export interface MentionHitLike {
  id: number;
  channelId: string;
  channelName: string;
  groupName: string | null;
  threadId: number | null;
}

/** "# geral · Nave": canal e constelação, em uma linha. */
export function mentionPlace(hit: Pick<MentionHitLike, "channelName" | "groupName">): string {
  return hit.groupName ? `# ${hit.channelName} · ${hit.groupName}` : `# ${hit.channelName}`;
}

/**
 * Para onde abrir uma menção: o canal e a mensagem a rolar. Resposta de tópico leva à ORIGEM do tópico (a resposta mora
 * no painel do tópico, que não existe fora dele), como as mensagens salvas.
 */
export function mentionTarget(hit: Pick<MentionHitLike, "id" | "channelId" | "threadId">): { channelId: string; jumpTo: number } {
  return { channelId: hit.channelId, jumpTo: hit.threadId ?? hit.id };
}
