import { createContext } from "react";
import type { AuthUser } from "../lib/api";

/**
 * Em que pé está o login:
 * - loading: conferindo com o servidor se a sessão guardada ainda vale
 * - anonymous: ninguém logado (mostra a tela de entrada)
 * - authenticated: conta ou convidado logado
 * - unreachable: o servidor não respondeu (a sessão guardada é mantida para tentar de novo)
 */
export type AuthState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; user: AuthUser }
  | { status: "unreachable"; message: string };

export interface AuthContextValue {
  state: AuthState;
  login: (username: string, password: string) => Promise<void>;
  /** `inviteCode`: convite válido que dispensa o código de acesso do servidor. */
  register: (username: string, password: string, code: string, inviteCode?: string, avatar?: string) => Promise<void>;
  enterAsGuest: (displayName: string, code: string, inviteCode?: string, avatar?: string) => Promise<void>;
  /** Atualiza o avatar mostrado no app (depois de o servidor já ter salvo a troca). */
  setAvatar: (avatar: string | null) => void;
  /** Atualiza o banner mostrado no app (depois de o servidor já ter salvo a troca). */
  setBanner: (banner: string | null) => void;
  /** Atualiza a moldura mostrada no app (depois de o servidor já ter salvo a troca). */
  setFrame: (frame: string | null) => void;
  /** Atualiza o selo mostrado no app (depois de o servidor já ter salvo a troca). */
  setBadge: (badge: string | null) => void;
  logout: () => Promise<void>;
  /** Tenta falar de novo com o servidor (usado na tela "servidor indisponível"). */
  retry: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
