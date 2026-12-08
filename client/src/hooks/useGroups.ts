import { useCallback, useEffect, useRef, useState } from "react";
import { fetchGroups, type Group } from "../lib/api";
import { samePayload } from "../lib/samePayload";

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
      // Mesmo conteúdo = mesma lista: o lobby e a chamada não redesenham a cada consulta.
      if (mounted.current) setGroups((current) => (current && samePayload(current, next) ? current : next));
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
    // Voltou para a aba: atualiza na hora em vez de esperar o próximo ciclo.
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, intervalMs]);

  return { groups, refresh };
}
