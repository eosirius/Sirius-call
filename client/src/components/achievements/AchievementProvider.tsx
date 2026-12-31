import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AchievementContext, type AchievementValue } from "../../contexts/achievementContext";
import { useChat } from "../../hooks/useChat";
import { fetchUnseenAchievements, markAchievementsSeen, type AchievementUnlock, type AuthUser } from "../../lib/api";
import { addNotification } from "../../lib/notifications/center";
import AchievementToast from "./AchievementToast";

/**
 * Conquistas novas: escuta o evento `achievement_unlocked` (a conexão em tempo real do chat), mostra um toast de cada vez
 * e guarda quais ainda não foram vistas na Coleção (o selo "Novo", que o servidor também guarda para quem estava offline).
 * Só contas têm conquistas; para convidado não faz nada. Fica DENTRO do ChatProvider.
 */
export default function AchievementProvider({ user, children }: { user: AuthUser; children: ReactNode }) {
  const { store } = useChat();
  const isAccount = user.kind === "user";
  const [unseen, setUnseen] = useState<string[]>([]);
  const [queue, setQueue] = useState<AchievementUnlock[]>([]);

  // O que ficou sem ver desde a última vez (ganho com o app fechado).
  useEffect(() => {
    if (!isAccount) return;
    let alive = true;
    fetchUnseenAchievements()
      .then((ids) => alive && setUnseen(ids))
      .catch(() => undefined); // sem o selo, o app funciona igual
    return () => {
      alive = false;
    };
  }, [isAccount, user.id]);

  useEffect(() => {
    if (!isAccount) return;
    return store.onUnlockEvent((unlock) => {
      addNotification({ kind: "achievement", title: `Conquista: ${unlock.name}`, body: unlock.description, achievementId: unlock.achievementId });
      setUnseen((list) => (list.includes(unlock.achievementId) ? list : [...list, unlock.achievementId]));
      // Duas abas abertas recebem o mesmo evento: cada uma mostra o seu toast, mas nunca o mesmo duas vezes na fila.
      setQueue((list) => (list.some((x) => x.achievementId === unlock.achievementId) ? list : [...list, unlock]));
    });
  }, [store, isAccount]);

  const markSeen = useCallback((ids?: string[]) => {
    setUnseen((list) => (ids ? list.filter((id) => !ids.includes(id)) : []));
    void markAchievementsSeen(ids)
      .then((left) => setUnseen(left))
      .catch(() => undefined);
  }, []);

  const dismiss = useCallback(() => setQueue((list) => list.slice(1)), []);

  const value = useMemo<AchievementValue>(() => ({ unseen, markSeen }), [unseen, markSeen]);
  const current = queue[0] ?? null;

  return (
    <AchievementContext.Provider value={value}>
      {children}
      {isAccount && current && <AchievementToast key={current.achievementId} unlock={current} remaining={queue.length - 1} onDone={dismiss} />}
    </AchievementContext.Provider>
  );
}
