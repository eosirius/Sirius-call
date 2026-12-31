import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FriendsContext, type FriendsContextValue } from "../contexts/friendsContext";
import { useChat } from "../hooks/useChat";
import {
  acceptFriendRequest,
  answerMessageRequest,
  blockPerson,
  fetchFriends,
  markDirectRead,
  removeFriendRelation,
  sendFriendRequest,
  setAutoAway,
  setFriendPresence,
  setCustomStatus as setFriendCustomStatus,
  unblockPerson,
  type AuthUser,
  type FriendsOverview,
  type Presence,
} from "../lib/api";
import { samePayload } from "../lib/samePayload";
import { setSelfPresence } from "../lib/presence/self";
import { addNotification } from "../lib/notifications/center";
import { playSound } from "../lib/sounds/engine";

const POLL_MS = 5000;

/**
 * A lista de amigos da conta, sempre atualizada: consulta o servidor a cada poucos segundos (status e chamadas) e na hora
 * em que o servidor avisa (pedido novo, amizade aceita, mensagem direta). Convidados não têm amigos: nada é consultado.
 */
export default function FriendsProvider({ user, children }: { user: AuthUser; children: ReactNode }) {
  const enabled = user.kind === "user";
  const { store } = useChat();
  const [overview, setOverview] = useState<FriendsOverview | null>(null);
  const mounted = useRef(true);

  // Pedido de amizade ou solicitação de mensagem nova: toca o som de notificação (se ligado). A primeira consulta só marca o ponto de partida.
  const seenIncoming = useRef<{ friends: number; requests: number } | null>(null);
  const loggedIncoming = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!overview) return;
    const now = { friends: overview.incoming.length, requests: overview.messageRequests.length };
    const before = seenIncoming.current;
    seenIncoming.current = now;
    if (before && (now.friends > before.friends || now.requests > before.requests)) playSound("notify");
    // Histórico da Central de notificações: só o que CHEGOU depois da primeira consulta (e uma vez só: apagar do histórico não faz voltar).
    const incomingKeys = new Set<string>();
    for (const person of overview.incoming) incomingKeys.add(`friend:${person.id}:${person.at}`);
    for (const req of overview.messageRequests) incomingKeys.add(`request:${req.id}:${req.at}`);
    if (before) {
      for (const person of overview.incoming) {
        const key = `friend:${person.id}:${person.at}`;
        if (!loggedIncoming.current.has(key)) addNotification({ kind: "friend", title: `${person.name} quer ser seu amigo`, body: "", dedupeKey: key });
      }
      for (const req of overview.messageRequests) {
        const key = `request:${req.id}:${req.at}`;
        if (!loggedIncoming.current.has(key))
          addNotification({ kind: "request", title: `${req.name} enviou uma solicitação de mensagem`, body: req.lastBody, channelId: req.channelId, dedupeKey: key });
      }
    }
    loggedIncoming.current = incomingKeys;
  }, [overview]);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      const next = await fetchFriends();
      if (mounted.current) setOverview((current) => (current && samePayload(current, next) ? current : next));
    } catch {
      // Falha de rede passageira: mantém o que já estava na tela.
    }
  }, [enabled]);

  useEffect(() => {
    mounted.current = true;
    if (!enabled) return;
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    // O servidor avisa de mudanças: junta avisos seguidos numa consulta só.
    let pending: ReturnType<typeof setTimeout> | undefined;
    const off = store.onFriendsSignal(() => {
      clearTimeout(pending);
      pending = setTimeout(() => void refresh(), 250);
    });
    return () => {
      mounted.current = false;
      clearInterval(timer);
      clearTimeout(pending);
      document.removeEventListener("visibilitychange", onVisible);
      off();
    };
  }, [enabled, refresh, store]);

  const request = useCallback(
    async (target: { username: string } | { userId: string }) => {
      const state = await sendFriendRequest(target);
      await refresh();
      return state;
    },
    [refresh]
  );
  const accept = useCallback(async (userId: string) => (await acceptFriendRequest(userId), refresh()), [refresh]);
  const remove = useCallback(async (userId: string) => (await removeFriendRelation(userId), refresh()), [refresh]);
  const block = useCallback(async (userId: string) => (await blockPerson(userId), refresh()), [refresh]);
  const unblock = useCallback(async (userId: string) => (await unblockPerson(userId), refresh()), [refresh]);

  const setPresence = useCallback(async (presence: Presence, minutes?: number) => {
    const saved = await setFriendPresence(presence, minutes);
    setSelfPresence(saved.presence);
    setOverview((current) => (current ? { ...current, presence: saved.presence, presenceUntil: saved.presenceUntil, presenceAuto: false } : current));
  }, []);

  const autoAway = useCallback(async (kind: "away" | "back") => {
    const saved = await setAutoAway(kind);
    setOverview((current) => (current ? { ...current, presence: saved.presence, presenceAuto: saved.presenceAuto, presenceUntil: null } : current));
  }, []);

  const saveCustomStatus = useCallback(async (text: string, emoji: string | null, minutes?: number) => {
    const saved = await setFriendCustomStatus(text, emoji, minutes);
    setOverview((current) => (current ? { ...current, customStatus: saved.customStatus, customStatusUntil: saved.customStatusUntil } : current));
  }, []);

  // O servidor é quem manda: o modo vigente (já sem o que venceu) vai para o "não perturbe" que silencia som e aviso.
  const presence = overview?.presence ?? "online";
  useEffect(() => {
    setSelfPresence(presence);
    return () => setSelfPresence("online");
  }, [presence]);

  // Modo com duração: ao vencer, volta a Disponível (e avisa os amigos, que só leem o servidor).
  const presenceUntil = overview?.presenceUntil ?? null;
  useEffect(() => {
    if (presenceUntil === null) return;
    const wait = Math.max(0, presenceUntil - Date.now());
    const timer = setTimeout(() => {
      setPresence("online").catch(() => void refresh());
    }, wait + 500);
    return () => clearTimeout(timer);
  }, [presenceUntil, setPresence, refresh]);

  const markRead = useCallback(async (userId: string) => {
    // Tira o selo na hora; o servidor confirma na próxima consulta.
    setOverview((current) => {
      if (!current) return current;
      const friend = current.friends.find((f) => f.id === userId);
      if (!friend) {
        // Conversa com quem não é amigo (solicitação recebida ou conversa aceita).
        const request = current.messageRequests.find((r) => r.id === userId);
        const talk = current.conversations.find((c) => c.id === userId);
        const unread = (request?.unread ?? 0) + (talk?.unread ?? 0);
        if (unread === 0) return current;
        return {
          ...current,
          messageRequests: current.messageRequests.map((r) => (r.id === userId ? { ...r, unread: 0 } : r)),
          conversations: current.conversations.map((c) => (c.id === userId ? { ...c, unread: 0 } : c)),
          attention: Math.max(0, current.attention - unread),
        };
      }
      if (friend.dm.unread === 0) return current;
      return {
        ...current,
        friends: current.friends.map((f) => (f.id === userId ? { ...f, dm: { ...f.dm, unread: 0 } } : f)),
        attention: Math.max(0, current.attention - friend.dm.unread),
      };
    });
    try {
      await markDirectRead(userId);
    } catch {
      // O servidor confere de novo na próxima consulta.
    }
  }, []);

  const answerRequest = useCallback(
    async (userId: string, accept: boolean) => {
      await answerMessageRequest(userId, accept);
      await refresh();
    },
    [refresh]
  );

  const value = useMemo<FriendsContextValue>(
    () => ({
      enabled,
      overview,
      refresh,
      request,
      accept,
      remove,
      block,
      unblock,
      setPresence,
      autoAway,
      setCustomStatus: saveCustomStatus,
      markRead,
      answerMessageRequest: answerRequest,
      friendOfChannel: (channelId) => overview?.friends.find((f) => f.dm.channelId === channelId) ?? null,
    }),
    [enabled, overview, refresh, request, accept, remove, block, unblock, setPresence, autoAway, saveCustomStatus, markRead, answerRequest]
  );

  return <FriendsContext.Provider value={value}>{children}</FriendsContext.Provider>;
}
