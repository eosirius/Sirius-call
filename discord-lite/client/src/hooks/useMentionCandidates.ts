import { useEffect, useState } from "react";
import { fetchMembers } from "../lib/api";

export interface MentionCandidate {
  id: string;
  /** "all" = @todos, "role" = um cargo; ausente = uma pessoa. */
  kind?: "all" | "role";
  /** Só em cargos: a cor (id da paleta) e o emoji. */
  color?: string | null;
  icon?: string | null;
  /** O nome que vale na constelação (o apelido, se a pessoa tem um). É este que o servidor reconhece depois do @. */
  name: string;
}

const cache = new Map<string, { at: number; list: MentionCandidate[] }>();
const FRESH_MS = 60_000;

/**
 * As pessoas que podem ser mencionadas num canal de constelação. Só consulta o servidor na primeira vez que a pessoa
 * digita "@" (`wanted`), e guarda por um minuto para não repetir a cada tecla. Sem `groupId` (conversa direta): lista vazia.
 */
export function useMentionCandidates(groupId: string | undefined, selfId: string, wanted: boolean): MentionCandidate[] {
  const [list, setList] = useState<MentionCandidate[]>(() => (groupId ? (cache.get(groupId)?.list ?? []) : []));

  useEffect(() => {
    if (!groupId) {
      setList([]);
      return;
    }
    const hit = cache.get(groupId);
    if (hit) setList(hit.list);
    if (!wanted || (hit && Date.now() - hit.at < FRESH_MS)) return;
    let alive = true;
    fetchMembers(groupId)
      .then((members) => {
        const next = members.filter((m) => m.id !== selfId && !m.guest).map((m) => ({ id: m.id, name: m.name }));
        cache.set(groupId, { at: Date.now(), list: next });
        if (alive) setList(next);
      })
      .catch(() => {
        // Sem lista, o "@" continua sendo texto normal.
      });
    return () => {
      alive = false;
    };
  }, [groupId, selfId, wanted]);

  return list;
}
