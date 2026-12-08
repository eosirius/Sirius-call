import { useCallback, useEffect, useRef, useState } from "react";
import { fetchGroups, type Group } from "../lib/api";

export interface GroupsState {
  /** null enquanto a primeira consulta não terminou. */
  groups: Group[] | null;
  /** Consulta de novo agora (usado depois de criar ou apagar algo). */
  refresh: () => Promise<void>;
}

/** Lista os grupos da pessoa com quem está em cada canal, atualizando a cada poucos segundos. */
export function useGroups(intervalMs = 5000): GroupsState {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const next = await fetchGroups();
      if (mounted.current) setGroups(next);
    } catch {
      // Falha de rede passageira: mantém o que já estava na tela.
      if (mounted.current) setGroups((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh(); // aba escondida não consulta
    }, intervalMs);
    return () => {
      mounted.current = false;
      clearInterval(timer);
    };
  }, [refresh, intervalMs]);

  return { groups, refresh };
}
