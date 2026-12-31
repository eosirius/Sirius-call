/** Atalho "↑ no campo vazio edita a sua última mensagem" (como no Discord). Regras puras, sem React. */

/** Só o que as regras leem de uma mensagem. */
export interface EditableShape {
  id: number;
  authorId: string;
  sticker?: string | null;
  poll?: unknown;
  event?: unknown;
}

/** Eu posso editar esta mensagem? Só as minhas, e não figurinha, enquete nem evento. A mesma regra do botão de lápis. */
export function canEditMessage(message: EditableShape, selfId: string): boolean {
  return message.authorId === selfId && !message.sticker && !message.poll && !message.event;
}

/** O id da minha mensagem mais recente que dá para editar, ou null. */
export function lastEditableId(messages: readonly EditableShape[], selfId: string): number | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (canEditMessage(messages[i], selfId)) return messages[i].id;
  }
  return null;
}

export interface KeyState {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  isComposing: boolean;
}

/** A tecla pede para editar a última mensagem? ↑ sozinha, com o campo totalmente vazio, sem lista de menções/comandos aberta. */
export function opensLastEdit(event: KeyState, draft: string, listOpen: boolean): boolean {
  if (event.key !== "ArrowUp" || event.isComposing || listOpen) return false;
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return false;
  return draft === "";
}
