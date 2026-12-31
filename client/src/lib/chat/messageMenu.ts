import { REMIND_CHOICES } from "./remindMessage";

/** O menu do botão direito numa mensagem: quais itens aparecem e quando o menu do navegador fica no lugar dele. Puro, sem React. */

export type MessageAction = "reply" | "copy-text" | "copy-link" | "pin" | "save" | "remind" | "remind-1h" | "remind-3h" | "remind-tomorrow" | "thread" | "edit" | "delete";

export interface MessageMenuContext {
  hasText: boolean;
  canCopyLink: boolean;
  canPin: boolean;
  pinned: boolean;
  canSave: boolean;
  saved: boolean;
  canRemind: boolean;
  canThread: boolean;
  hasThread: boolean;
  canEdit: boolean;
  canDelete: boolean;
}

export interface MessageMenuItem {
  action: MessageAction;
  label: string;
  /** Item perigoso: pede um segundo clique. */
  danger?: boolean;
  /** Escolhas de um submenu: clicar no item abre estas em vez de agir. */
  children?: MessageMenuItem[];
}

/** Os itens, na ordem de uso: responder e copiar primeiro, o que muda a mensagem depois, e apagar por último. */
export function messageMenuItems(ctx: MessageMenuContext): MessageMenuItem[] {
  const items: MessageMenuItem[] = [{ action: "reply", label: "Responder" }];
  if (ctx.hasText) items.push({ action: "copy-text", label: "Copiar texto" });
  if (ctx.canCopyLink) items.push({ action: "copy-link", label: "Copiar link da mensagem" });
  if (ctx.canPin) items.push({ action: "pin", label: ctx.pinned ? "Desafixar" : "Fixar" });
  if (ctx.canSave) items.push({ action: "save", label: ctx.saved ? "Tirar das salvas" : "Salvar mensagem" });
  if (ctx.canRemind) {
    items.push({
      action: "remind",
      label: "Lembrar-me disto…",
      children: REMIND_CHOICES.map((c) => ({ action: `remind-${c.id}` as const, label: c.label })),
    });
  }
  if (ctx.canThread) items.push({ action: "thread", label: ctx.hasThread ? "Abrir tópico" : "Criar tópico" });
  if (ctx.canEdit) items.push({ action: "edit", label: "Editar" });
  if (ctx.canDelete) items.push({ action: "delete", label: "Apagar", danger: true });
  return items;
}

/** Só o que a regra lê do elemento clicado. */
export interface ClickTarget {
  closest?: (selector: string) => unknown;
}

/** Deixa o menu do navegador quando ele é mais útil: texto selecionado (copiar), link, imagem, vídeo ou campo de texto. */
export function keepNativeMenu(target: ClickTarget | null, selectedText: string): boolean {
  if (selectedText.trim() !== "") return true;
  if (!target || typeof target.closest !== "function") return false;
  return Boolean(target.closest("a, img, video, audio, textarea, input, select"));
}
