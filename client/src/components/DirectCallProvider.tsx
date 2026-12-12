import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DirectCallContext, type DirectCallContextValue } from "../contexts/directCallContext";
import { useChat } from "../hooks/useChat";
import { answerCall, endCall, fetchCurrentCall, fetchToken, inviteCall, type AuthUser, type DirectCallEnd, type DirectCallEvent, type DirectCallView, type Session } from "../lib/api";
import { playSound } from "../lib/sounds/engine";
import DirectCallBanner from "./call/DirectCallBanner";

interface DirectCallProviderProps {
  user: AuthUser;
  /** A sala em que estou agora (null no lobby). */
  room: string | null;
  /** A ligação foi atendida (ou eu liguei): entra na sala dela. */
  onJoin: (session: Session) => void;
  /** A ligação em que eu estava na sala acabou: sai da sala e mostra o aviso. */
  onEndedInRoom: (room: string, message: string) => void;
  /** A ligação acabou sem eu estar na sala (perdida, cancelada, recusada). */
  onNotice: (message: string) => void;
  children: ReactNode;
}

const RING_EVERY_MS = 3200;
const DIAL_EVERY_MS = 3600;

function endMessage(reason: DirectCallEnd, role: "caller" | "callee", peer: string): string {
  switch (reason) {
    case "declined":
      return `${peer} recusou a ligação.`;
    case "canceled":
      return `${peer} cancelou a ligação.`;
    case "missed":
      return role === "caller" ? `${peer} não atendeu.` : `Ligação perdida de ${peer}.`;
    case "hangup":
      return `${peer} desligou.`;
    case "expired":
      return "A ligação terminou (a sala ficou vazia).";
  }
}

/**
 * Ligações diretas entre amigos: guarda a ligação em que estou, avisa quando tocam (tempo real), toca o som de chamando,
 * entra e sai da sala `dc:...` e mostra o aviso de "está te ligando". A ligação só existe no servidor enquanto dura.
 * Precisa ficar dentro do ChatProvider (os avisos vêm pela mesma conexão de tempo real).
 */
export default function DirectCallProvider({ user, room, onJoin, onEndedInRoom, onNotice, children }: DirectCallProviderProps) {
  const { store } = useChat();
  const [call, setCall] = useState<DirectCallView | null>(null);
  const callRef = useRef<DirectCallView | null>(null);
  const joinedId = useRef<string | null>(null);
  const handlers = useRef({ room, onJoin, onEndedInRoom, onNotice });
  const isAccount = user.kind === "user";

  useEffect(() => {
    handlers.current = { room, onJoin, onEndedInRoom, onNotice };
  });

  const change = useCallback((next: DirectCallView | null) => {
    callRef.current = next;
    setCall(next);
  }, []);

  /** Pede o token da ligação e entra na sala (uma vez por ligação). */
  const enter = useCallback(
    async (target: DirectCallView) => {
      if (joinedId.current === target.id) return;
      joinedId.current = target.id;
      try {
        handlers.current.onJoin(await fetchToken({ kind: "call", callId: target.id }));
      } catch (err) {
        joinedId.current = null;
        if (callRef.current?.id === target.id) change(null);
        void endCall(target.id).catch(() => undefined);
        handlers.current.onNotice(err instanceof Error ? err.message : "Não foi possível entrar na ligação.");
      }
    },
    [change]
  );

  // Avisos de tempo real: tocando, atendida, encerrada.
  useEffect(() => {
    if (!isAccount) return;
    return store.onCallEvent((event: DirectCallEvent) => {
      if (event.type === "update") {
        change(event.call);
        if (event.call.role === "caller") void enter(event.call);
        return;
      }
      const current = callRef.current;
      if (!current || current.id !== event.id) return; // fui eu que desliguei: já foi tratado
      change(null);
      joinedId.current = null;
      const message = endMessage(event.reason, current.role, event.peerName);
      if (handlers.current.room === current.room) handlers.current.onEndedInRoom(current.room, message);
      else handlers.current.onNotice(message);
    });
  }, [store, isAccount, change, enter]);

  // Ao abrir o app e ao reconectar: recupera a ligação em que eu estava (recarreguei a página, a rede caiu...).
  useEffect(() => {
    if (!isAccount) return;
    let wasOnline = false;
    let alive = true;
    async function recover() {
      let server: DirectCallView | null;
      try {
        server = await fetchCurrentCall();
      } catch {
        return;
      }
      if (!alive) return;
      const known = callRef.current;
      if (!server) {
        if (known) {
          change(null);
          joinedId.current = null;
          if (handlers.current.room === known.room) handlers.current.onEndedInRoom(known.room, "A ligação terminou.");
        }
        return;
      }
      change(server);
      if (server.role === "caller" || server.state === "active") void enter(server);
    }
    void recover();
    const stop = store.subscribe(() => {
      const online = store.getConnection() === "online";
      if (online && !wasOnline) void recover();
      wasOnline = online;
    });
    return () => {
      alive = false;
      stop();
    };
  }, [store, isAccount, change, enter]);

  // Som de "chamando": quem recebe ouve o toque; quem liga ouve o "tu-tu".
  const ringing = call?.state === "ringing" ? call.role : null;
  useEffect(() => {
    if (!ringing) return;
    const name = ringing === "callee" ? "ring" : "dial";
    playSound(name);
    const timer = window.setInterval(() => playSound(name), ringing === "callee" ? RING_EVERY_MS : DIAL_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [ringing]);

  const start = useCallback(
    async (friendId: string) => {
      if (callRef.current) throw new Error("Você já está numa ligação.");
      const created = await inviteCall(friendId);
      change(created);
      await enter(created);
    },
    [change, enter]
  );

  const answer = useCallback(
    async (accept: boolean) => {
      const current = callRef.current;
      if (!current || current.role !== "callee") return;
      try {
        const next = await answerCall(current.id, accept);
        change(next);
        if (next && accept) await enter(next);
      } catch (err) {
        change(null);
        throw err;
      }
    },
    [change, enter]
  );

  const hangup = useCallback(async () => {
    const current = callRef.current;
    if (!current) return;
    change(null);
    joinedId.current = null;
    try {
      if (current.state === "ringing" && current.role === "callee") await answerCall(current.id, false);
      else await endCall(current.id);
    } catch {
      // Já tinha acabado do outro lado.
    }
  }, [change]);

  const value = useMemo<DirectCallContextValue>(() => ({ call, start, answer, hangup }), [call, start, answer, hangup]);

  return (
    <DirectCallContext.Provider value={value}>
      {children}
      <DirectCallBanner call={call} onAnswer={answer} onHangup={hangup} />
    </DirectCallContext.Provider>
  );
}
