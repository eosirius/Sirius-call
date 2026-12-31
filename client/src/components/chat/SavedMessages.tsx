import { useEffect } from "react";
import { useAuth } from "../../hooks/useAuth";
import { toggleSaved, useSaved } from "../../lib/chat/saved";
import type { SavedMessageItem } from "../../lib/api";
import { BookmarkIcon } from "../icons";

/** O texto curto de uma mensagem salva (a legenda, ou o que ela carrega: figurinha, foto, vídeo). Sempre texto puro. */
function preview(item: SavedMessageItem): string {
  const m = item.message;
  if (m.body.trim() !== "") return m.body.length > 140 ? `${m.body.slice(0, 140)}…` : m.body;
  if (m.sticker) return "Figurinha";
  if (m.attachment) return m.attachment.kind === "video" ? "Vídeo" : "Foto";
  return "Mensagem";
}

/**
 * O painel "Mensagens salvas" do cabeçalho do chat: a lista pessoal (só você vê), da mais recente salva para a mais antiga.
 * Abrir leva até a mensagem no canal; o marcador tira da lista.
 */
export default function SavedMessages({ onOpen, onClose }: { onOpen: (item: SavedMessageItem) => void; onClose: () => void }) {
  const { state } = useAuth();
  const saved = useSaved(true, state.status === "authenticated" ? state.user.id : null);

  useEffect(() => {
    void saved.reload();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
      <section aria-label="Mensagens salvas" className="ui-pop absolute right-2 top-full z-40 mt-1 flex max-h-[70vh] w-96 max-w-[calc(100vw-1.5rem)] origin-top-right flex-col rounded-2xl bg-surface-700 panel">
        <header className="flex items-center justify-between gap-2 border-b border-surface-600/60 px-3 py-2">
          <h3 className="text-sm font-semibold">Mensagens salvas</h3>
          <span className="text-xs tabular-nums text-gray-400">
            {saved.items.length}/{saved.limit}
          </span>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {!saved.loaded ? (
            <p className="px-3 py-6 text-center text-sm text-gray-400">Carregando…</p>
          ) : saved.items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-gray-400">Nada salvo ainda. Passe o mouse numa mensagem e toque no marcador para guardar. Só você vê esta lista.</p>
          ) : (
            <ul className="space-y-1">
              {saved.items.map((item) => (
                <li key={`${item.channelId}#${item.message.id}`} className="group flex items-start gap-1 rounded-xl hover:bg-surface-600/60">
                  <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 rounded-xl px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent">
                    <span className="block truncate text-xs text-gray-400">
                      {item.channelLabel}
                      {item.groupName ? ` · ${item.groupName}` : ""}
                    </span>
                    <span className="block truncate text-xs font-semibold text-gray-200">{item.message.authorName}</span>
                    <span className="block break-words text-sm text-ink [overflow-wrap:anywhere]">{preview(item)}</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Tirar das salvas"
                    title="Tirar das salvas"
                    onClick={() => void toggleSaved(item.channelId, item.message.id, false)}
                    className="mr-1 mt-1.5 shrink-0 rounded-lg p-1.5 text-accent outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <BookmarkIcon className="h-4 w-4" />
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

export { BookmarkIcon };
