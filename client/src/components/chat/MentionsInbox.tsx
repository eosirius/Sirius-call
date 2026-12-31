import { useEffect, useState } from "react";
import { listMentions, type SearchMessageHit } from "../../lib/api";
import { formatMessageTime } from "../../lib/chat/format";
import { mentionPlace } from "../../lib/chat/mentionsInbox";
import SkeletonRows from "../Skeleton";

/**
 * A caixa de menções do cabeçalho do chat: as últimas mensagens que citam você (seu nome, seu apelido, @todos ou um cargo seu)
 * nas constelações em que você está, da mais nova para a mais antiga. Abrir leva até a mensagem.
 */
export default function MentionsInbox({ onOpen, onClose }: { onOpen: (hit: SearchMessageHit) => void; onClose: () => void }) {
  const [hits, setHits] = useState<SearchMessageHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listMentions()
      .then((list) => alive && setHits(list))
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "Não foi possível carregar as menções."));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden="true" />
      <section aria-label="Menções" className="ui-pop absolute right-2 top-full z-40 mt-1 flex max-h-[70vh] w-96 max-w-[calc(100vw-1.5rem)] origin-top-right flex-col rounded-2xl bg-surface-700 panel">
        <header className="border-b border-surface-600/60 px-3 py-2">
          <h3 className="text-sm font-semibold">Menções</h3>
          <p className="text-xs text-gray-400">Mensagens que citam você, nas suas constelações.</p>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {error ? (
            <p role="alert" className="px-3 py-6 text-center text-sm text-red-400">
              {error}
            </p>
          ) : hits === null ? (
            <SkeletonRows count={3} />
          ) : hits.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-gray-400">Ninguém citou você por enquanto.</p>
          ) : (
            <ul className="space-y-1">
              {hits.map((hit) => (
                <li key={`${hit.channelId}#${hit.id}`}>
                  <button type="button" onClick={() => onOpen(hit)} className="block w-full rounded-xl px-3 py-2 text-left outline-none hover:bg-surface-600/60 focus-visible:ring-2 focus-visible:ring-accent">
                    <span className="flex items-baseline justify-between gap-2 text-xs text-gray-400">
                      <span className="truncate">{mentionPlace(hit)}</span>
                      <time dateTime={new Date(hit.createdAt).toISOString()} className="shrink-0">
                        {formatMessageTime(hit.createdAt)}
                      </time>
                    </span>
                    <span className="block truncate text-xs font-semibold text-gray-200">{hit.authorName}</span>
                    <span className="block break-words text-sm text-ink [overflow-wrap:anywhere]">{hit.snippet}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
