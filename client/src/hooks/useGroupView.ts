import { useCallback, useState } from "react";
import { joinInvite, type Group } from "../lib/api";

/**
 * Qual constelação está sendo vista, e a entrada por convite (que também seleciona o grupo novo).
 * Serve ao lobby e à chamada, que mostram a mesma navegação.
 */
export function useGroupView(
  groups: Group[] | null,
  refresh: () => Promise<void>,
  show: (message: string, tone?: "error" | "success") => void,
  /** Sala da chamada atual: sem escolha da pessoa, mostramos o grupo desse canal. */
  currentRoom?: string
) {
  const [viewGroupId, setViewGroupId] = useState<string | null>(null);

  const home = currentRoom ? (groups?.find((g) => g.channels.some((c) => c.room === currentRoom)) ?? null) : null;
  // O que a pessoa escolheu; senão o grupo do canal atual; senão o primeiro.
  const viewed = groups?.find((g) => g.id === viewGroupId) ?? home ?? groups?.[0] ?? null;

  /** Entra num grupo com um convite, seleciona o grupo e avisa. Lança erro se o convite não valer. */
  const acceptInvite = useCallback(
    async (code: string) => {
      const { group, alreadyMember } = await joinInvite(code);
      setViewGroupId(group.id);
      await refresh();
      show(alreadyMember ? `Você já está em ${group.name}.` : `Você entrou em ${group.name}!`);
    },
    [refresh, show]
  );

  return { viewed, setViewGroupId, acceptInvite };
}
