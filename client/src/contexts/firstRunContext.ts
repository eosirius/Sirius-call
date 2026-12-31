import { createContext } from "react";
import type { FirstRunAction } from "../lib/onboarding/firstRun";

export interface FirstRunValue {
  /** O tutorial está em andamento (aberto ou minimizado). */
  active: boolean;
  /** O tutorial está na tela agora (não minimizado). Outras janelas automáticas esperam por isso. */
  visible: boolean;
  /** Ação pedida por um botão de passo, esperando o AppFrame abrir a janela certa. */
  pendingAction: FirstRunAction | null;
  /** O AppFrame avisa que já atendeu o pedido. */
  consumeAction: () => void;
  /** Abre o tutorial de novo (Configurações → Aplicativo). */
  restart: () => void;
}

export const FirstRunContext = createContext<FirstRunValue>({
  active: false,
  visible: false,
  pendingAction: null,
  consumeAction: () => {},
  restart: () => {},
});
