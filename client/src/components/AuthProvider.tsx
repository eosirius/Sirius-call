import { fadeOutApp } from "../lib/motion/ui";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AuthContext, type AuthContextValue, type AuthState } from "../contexts/authContext";
import {
  ApiError,
  fetchMe,
  isTwoFactorChallenge,
  loginAccount,
  loginGuest,
  logoutRequest,
  registerAccount,
  setAuthToken,
  setUnauthorizedHandler,
  type AuthSession,
} from "../lib/api";
import { clearAuthToken, loadAuthToken, saveAuthToken } from "../lib/auth/storage";

/** Guarda quem está logado e oferece entrar, sair e criar conta para o resto do app. */
export default function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  // Aumentar este número refaz a checagem inicial (botão "Tentar de novo").
  const [attempt, setAttempt] = useState(0);

  const forget = useCallback(() => {
    setAuthToken(null);
    clearAuthToken();
    setState({ status: "anonymous" });
  }, []);

  // Se o servidor recusar a sessão em qualquer chamada, voltamos para a tela de entrada.
  useEffect(() => {
    setUnauthorizedHandler(forget);
    return () => setUnauthorizedHandler(null);
  }, [forget]);

  // Ao abrir o site: se há uma sessão guardada, confere se ainda vale.
  useEffect(() => {
    const stored = loadAuthToken();
    if (!stored) {
      setState({ status: "anonymous" });
      return;
    }

    let cancelled = false;
    setState({ status: "loading" });
    setAuthToken(stored);

    fetchMe()
      .then((user) => {
        if (!cancelled) setState({ status: "authenticated", user });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          // O servidor não reconhece mais a sessão (venceu ou foi encerrada).
          forget();
        } else {
          // Servidor fora do ar ou com problema: mantém a sessão guardada para tentar de novo.
          const message = err instanceof Error ? err.message : "Não foi possível falar com o servidor.";
          setState({ status: "unreachable", message });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [attempt, forget]);

  const applySession = useCallback((session: AuthSession) => {
    setAuthToken(session.token);
    saveAuthToken(session.token);
    setState({
      status: "authenticated",
      user: {
        id: session.id,
        kind: session.kind,
        displayName: session.displayName,
        avatar: session.avatar ?? null,
        banner: session.banner ?? null,
        frame: session.frame ?? null,
        badge: session.badge ?? null,
      },
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      async login(username, password, code) {
        const result = await loginAccount(username, password, code);
        // Conta com verificação em duas etapas: ainda falta o código (a tela de entrada pede).
        if (isTwoFactorChallenge(result)) return "two-factor";
        applySession(result);
        return "ok";
      },
      async register(username, password, avatar) {
        applySession(await registerAccount(username, password, avatar));
      },
      async enterAsGuest(displayName, avatar) {
        applySession(await loginGuest(displayName, avatar));
      },
      async logout() {
        // O app esmaece antes de voltar para a tela de entrada (a tela nova entra com fade).
        await fadeOutApp();
        try {
          await logoutRequest();
        } catch {
          // Mesmo se o servidor não responder, sair deste navegador sempre funciona.
        }
        forget();
      },
      setDisplayName(displayName) {
        setState((current) =>
          current.status === "authenticated" ? { status: "authenticated", user: { ...current.user, displayName } } : current
        );
      },
      setAvatar(avatar) {
        setState((current) =>
          current.status === "authenticated" ? { status: "authenticated", user: { ...current.user, avatar } } : current
        );
      },
      setBanner(banner) {
        setState((current) =>
          current.status === "authenticated" ? { status: "authenticated", user: { ...current.user, banner } } : current
        );
      },
      setFrame(frame) {
        setState((current) =>
          current.status === "authenticated" ? { status: "authenticated", user: { ...current.user, frame } } : current
        );
      },
      setBadge(badge) {
        setState((current) =>
          current.status === "authenticated" ? { status: "authenticated", user: { ...current.user, badge } } : current
        );
      },
      retry: () => setAttempt((n) => n + 1),
    }),
    [state, applySession, forget]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
