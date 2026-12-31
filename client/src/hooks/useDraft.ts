import { useCallback, useEffect, useRef, useState } from "react";
import { loadDraft, saveDraft } from "../lib/chat/drafts";

const SAVE_DELAY_MS = 500;

interface Pending {
  userId: string;
  conversation: string;
  text: string;
}

/**
 * O texto do campo de mensagem de uma conversa, com rascunho guardado: volta sozinho ao reabrir a conversa.
 * Trocar de conversa mostra o rascunho da nova; a gravação espera a pessoa parar de digitar e termina ao sair.
 */
export function useDraft(userId: string, conversation: string): [string, (text: string) => void] {
  const [state, setState] = useState(() => ({ conversation, text: loadDraft(userId, conversation) }));
  // O que ainda não foi gravado (guarda a própria conversa, para gravar no lugar certo mesmo depois de trocar).
  const pending = useRef<Pending | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    saveDraft(p.userId, p.conversation, p.text);
  }, []);

  let text = state.text;
  if (state.conversation !== conversation) {
    text = loadDraft(userId, conversation);
    setState({ conversation, text });
  }

  const setText = useCallback(
    (next: string) => {
      setState({ conversation, text: next });
      pending.current = { userId, conversation, text: next };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DELAY_MS);
    },
    [userId, conversation, flush]
  );

  // Trocar de conversa ou fechar: grava o que faltava (a limpeza roda com a conversa antiga ainda guardada em `pending`).
  useEffect(() => flush, [conversation, flush]);
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [flush]);

  return [text, setText];
}
