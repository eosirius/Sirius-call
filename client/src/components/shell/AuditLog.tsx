import { useCallback, useEffect, useState } from "react";
import { useAsyncAction } from "../../hooks/useAsyncAction";
import { fetchAudit, type AuditEntry, type Group } from "../../lib/api";
import { describeAudit, formatAuditTime } from "../../lib/audit";

interface AuditLogProps {
  group: Group;
}

/** O registro de moderação da constelação (cargos, remoções, banimentos, comando...), do mais novo para o mais antigo. */
export default function AuditLog({ group }: AuditLogProps) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const load = useAsyncAction();
  const { run: runLoad } = load;
  const groupId = group.id;

  const first = useCallback(
    () =>
      runLoad(async () => {
        const page = await fetchAudit(groupId);
        setEntries(page.entries);
        setHasMore(page.hasMore);
      }, "Não foi possível carregar o registro."),
    [groupId, runLoad]
  );

  useEffect(() => {
    void first();
  }, [first]);

  function older() {
    const last = entries?.[entries.length - 1];
    if (!last) return;
    void runLoad(async () => {
      const page = await fetchAudit(groupId, last.id);
      setEntries((current) => [...(current ?? []), ...page.entries]);
      setHasMore(page.hasMore);
    }, "Não foi possível carregar o registro.");
  }

  if (entries === null) {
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
      {load.error && (
        <p role="alert" className="mb-2 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
          {load.error}
        </p>
      )}
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-gray-400">Só as últimas ações ficam guardadas.</p>
        <button
          type="button"
          onClick={() => void first()}
          disabled={load.loading}
          className="rounded px-2 py-0.5 text-xs text-gray-300 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          Atualizar
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-gray-400">Nada registrado ainda.</p>
      ) : (
        <ol className="space-y-1.5" aria-label="Registro de moderação">
          {entries.map((e) => (
            <li key={e.id} className="text-sm">
              <span className="block text-gray-200">{describeAudit(e)}</span>
              <time dateTime={new Date(e.at).toISOString()} className="block text-xs text-gray-500">
                {formatAuditTime(e.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
      {hasMore && (
        <button
          type="button"
          onClick={older}
          disabled={load.loading}
          className="mt-3 w-full rounded-lg bg-surface-600 px-3 py-1.5 text-xs font-medium outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          Mostrar mais antigas
        </button>
      )}
    </>
  );
}
