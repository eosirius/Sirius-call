import { useCallback, useEffect, useState } from "react";
import { fetchMembers, type GroupMember } from "../lib/api";

/**
 * Os membros de uma constelação (quem é, status, data de entrada). Carrega ao abrir e atualiza de vez em quando enquanto a
 * página está à vista (gente entra, sai e fica online). `reload` consulta na hora (depois de uma ação).
 */
export function useGroupMembers(groupId: string, refreshMs = 15_000) {
  const [members, setMembers] = useState<GroupMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setMembers(await fetchMembers(groupId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os membros.");
    }
  }, [groupId]);

  useEffect(() => {
    setMembers(null);
    void reload();
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [reload, refreshMs]);

  return { members, error, reload };
}
