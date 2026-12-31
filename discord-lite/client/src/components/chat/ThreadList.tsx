import { useEffect, useState } from "react";
import { fetchChatThreads, type ThreadView } from "../../lib/api";
import { formatMessageTime } from "../../lib/chat/format";
import { isThreadArchived, repliesLabel } from "../../lib/chat/threads";
import { ThreadIcon } from "../icons";

/** A lista de tópicos do canal (abre pelo botão do cabeçalho do chat). `rev` muda quando algum tópico mudou: a lista pede de novo. */
export default function ThreadList({ channelId, rev, onOpen, onClose }: { channelId: string; rev: string; onOpen: (threadId: number) => void; onClose: () => void }) {
  const [threads, setThreads] = useState<ThreadView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "archived">("active");

  useEffect(() => {
    let alive = true;
    fetchChatThreads(channelId)
      .then((list) => {
        if (!alive) return;
        setThreads(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Não foi possível carregar os tópicos.");
      });
    return () => {
      alive = false;
    };
  }, [channelId, rev]);

  const now = Date.now();
  const shown = (threads ?? []).filter((t) => isThreadArchived(t, now) === (tab === "archived"));
  const activeCount = (threads ?? []).filter((t) => !isThreadArchived(t, now)).length;

  return (
    <div role="dialog" aria-label="Tópicos do canal" className="ui-pop panel absolute right-2 top-full z-30 mt-1 w-[min(24rem,calc(100%-1rem))] origin-top-right rounded-xl bg-surface-700">
      <div className="flex items-center gap-2 border-b border-surface-600/60 px-3 py-2">
        <ThreadIcon className="h-4 w-4 text-accent" />
        <h3 className="flex-1 text-sm font-semibold">Tópicos</h3>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded px-1.5 text-lg leading-none text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
          ×
        </button>
      </div>
      <div role="tablist" aria-label="Tipo de tópico" className="flex gap-1 px-2 pt-2">
        {(["active", "archived"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${tab === value ? "bg-surface-600 text-ink" : "text-gray-400 hover:text-ink"}`}
          >
            {value === "active" ? `Ativos${threads ? ` (${activeCount})` : ""}` : "Arquivados"}
          </button>
        ))}
      </div>
      <div aria-live="polite" className="max-h-72 overflow-y-auto p-1.5">
        {error ? (
          <p role="alert" className="px-2 py-3 text-center text-xs text-red-400">
            {error}
          </p>
        ) : threads === null ? (
          <p className="px-2 py-3 text-center text-xs text-gray-400">Carregando...</p>
        ) : shown.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-gray-400">
            {tab === "active" ? "Nenhum tópico ativo. Use o botão de tópico na barra de uma mensagem para abrir um." : "Nenhum tópico arquivado. Tópicos sem resposta por 24 horas vêm para cá."}
          </p>
        ) : (
          <ul className="space-y-1">
            {shown.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onOpen(t.id)}
                  className="block w-full rounded-lg bg-surface-800/60 px-2.5 py-2 text-left outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="block truncate text-sm font-semibold text-ink">{t.title}</span>
                  <span className="block truncate text-xs text-gray-400">
                    {repliesLabel(t.replies)} · {t.createdByName} · {formatMessageTime(t.lastAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
