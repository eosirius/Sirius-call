import { createContext } from "react";
import type { DirectCallView } from "../lib/api";

export interface DirectCallContextValue {
  /** A ligação direta em que estou (tocando ou em andamento); null se nenhuma. */
  call: DirectCallView | null;
  /** Liga para um amigo e entra na sala dele. Lança erro com a mensagem pronta se não der. */
  start: (friendId: string) => Promise<void>;
  /** Quem recebeu atende (true) ou recusa (false). */
  answer: (accept: boolean) => Promise<void>;
  /** Cancela enquanto toca ou desliga. */
  hangup: () => Promise<void>;
}

export const DirectCallContext = createContext<DirectCallContextValue | null>(null);
