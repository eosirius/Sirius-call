// Atalhos de teclado da chamada (como no Discord): Ctrl+Shift+M microfone, Ctrl+Shift+D ensurdecer, Ctrl+Shift+V câmera.
// No Mac é Cmd no lugar de Ctrl. Valem com o app em primeiro plano (o navegador não deixa um site ouvir teclas de outras janelas).

export type CallShortcut = "mic" | "deafen" | "camera";

interface KeyLike {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  isComposing?: boolean;
  repeat?: boolean;
}

/** Qual atalho da chamada esta tecla é (ou null). Usa `code`, então vale em qualquer layout de teclado; segurar a tecla não repete. */
export function matchCallShortcut(e: KeyLike): CallShortcut | null {
  if (e.isComposing || e.repeat || e.altKey || !e.shiftKey) return null;
  // Ctrl OU Cmd (nunca os dois juntos: aí é outra combinação do sistema).
  if (e.ctrlKey === e.metaKey) return null;
  switch (e.code) {
    case "KeyM":
      return "mic";
    case "KeyD":
      return "deafen";
    case "KeyV":
      return "camera";
    default:
      return null;
  }
}

/** O texto das teclas, para a dica do botão e para a lista de atalhos. */
export function shortcutLabel(shortcut: CallShortcut, mac: boolean): string {
  const key = shortcut === "mic" ? "M" : shortcut === "deafen" ? "D" : "V";
  return `${mac ? "Cmd" : "Ctrl"}+Shift+${key}`;
}

export function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}
