/** Atalho Alt+↑ / Alt+↓: ir para o canal anterior ou o próximo. Regras puras, sem React. */

export interface SwitchKey {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  isComposing: boolean;
}

export interface SwitchRequest {
  /** -1 = anterior, 1 = próximo. */
  direction: -1 | 1;
  /** Alt+Shift: só canais com mensagens não lidas. */
  unreadOnly: boolean;
}

/**
 * O que a tecla pede, ou null (não é o atalho). Alt+↑/↓ = canal anterior/próximo; Alt+Shift+↑/↓ = o anterior/próximo com não lidas.
 * Ctrl e Meta nunca entram. No Mac, Option+↑/↓ move o cursor dentro de um campo de texto, então lá o atalho só vale fora de campos.
 */
export function channelSwitchRequest(event: SwitchKey, typing: boolean, isMac: boolean): SwitchRequest | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return null;
  if (isMac && typing) return null;
  if (event.key === "ArrowUp") return { direction: -1, unreadOnly: event.shiftKey };
  if (event.key === "ArrowDown") return { direction: 1, unreadOnly: event.shiftKey };
  return null;
}
