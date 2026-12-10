import { useCallback, useEffect, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { fetchBans, unbanMember, type Group, type GroupBan } from "../../lib/api";
import { formatAuditTime } from "../../lib/audit";
import ConfirmButton from "../groups/ConfirmButton";

interface BansListProps {
  group: Group;
}

/** Quem está banido da constelação. Banido não entra por convite; desbanir não devolve a pessoa, só libera a volta (com um convite válido). */
export default function BansList({ group }: BansListProps) {
  const [bans, setBans] = useState<GroupBan[] | null>(null);
  const load = useAsyncAction();
  const act = useAsyncAction();
  const { run: runLoad } = load;
  const groupId = group.id;

  const reload = useCallback(
    () =>
      runLoad(async () => {
        setBans(await fetchBans(groupId));
      }, "Não foi possível carregar os banidos."),
    [groupId, runLoad]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  if (bans === null) {
    return load.error ? (
      <p role="alert" className="text-sm text-red-400">
        {load.error}
      </p>
    ) : (
      <p className="text-sm text-gray-400">Carregando...</p>
    );
  }

  return (
    <>
      {(act.error || load.error) && (
        <p role="alert" className="mb-2 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
          {act.error ?? load.error}
        </p>
      )}
      {bans.length === 0 ? (
        <p className="text-sm text-gray-400">Ninguém banido. Banidos saem da constelação e não voltam por convite enquanto estiverem aqui.</p>
      ) : (
        <ul className="space-y-1.5" aria-label="Banidos">
          {bans.map((b) => (
            <li key={b.userId} className="flex items-center gap-2 rounded-lg px-1 py-0.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{b.name}</span>
                <span className="block truncate text-xs text-gray-400">
                  por {b.bannedByName} · {formatAuditTime(b.bannedAt)}
                </span>
              </span>
              {b.canUnban && (
                <ConfirmButton
                  label="Desbanir"
                  confirmLabel="Desbanir?"
                  onConfirm={() =>
                    void act.run(async () => {
                      await unbanMember(groupId, b.userId);
                      await reload();
                    }, "Não foi possível desbanir.")
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
