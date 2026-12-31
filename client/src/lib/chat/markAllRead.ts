/** "Marcar tudo como lido": Shift+Esc em qualquer tela (o Esc sozinho continua fechando janelas e cancelando respostas). */

export interface KeyLike {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat?: boolean;
}

/** Shift+Esc puro, sem Ctrl/Cmd/Alt e sem repetir ao segurar a tecla. */
export function isMarkAllReadKey(e: KeyLike): boolean {
  return e.key === "Escape" && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat;
}

/** O aviso mostrado depois: diz quantas mensagens saíram da conta de não lidas (ou que não havia nada). */
export function markAllReadNotice(cleared: number): string {
  if (cleared <= 0) return "Você já está em dia: nada para marcar como lido.";
  return cleared === 1 ? "1 mensagem marcada como lida." : `${cleared} mensagens marcadas como lidas.`;
}
