import { useEffect, useState } from "react";
import { fetchPins, type ChatMessage } from "../../lib/api";
import { formatMessageTime } from "../../lib/chat/format";
import { PinIcon } from "../icons";

function summary(message: ChatMessage): string {
  const text = message.body.replace(/\s+/g, " ").trim();
  if (text) return text.length > 140 ? `${text.slice(0, 139)}…` : text;
  if (message.sticker) return "Figurinha";
  if (message.attachment) return message.attachment.kind === "video" ? "Vídeo" : "Foto";
  return "";
}

/** A lista de mensagens fixadas do canal (abre pelo botão do cabeçalho). `rev` muda quando alguma fixação mudou. */
export default function PinnedPanel({
  channelId,
  rev,
  canPin,
  onJump,
  onUnpin,
  onClose,
}: {
  channelId: string;
  rev: string;
  canPin: boolean;
  onJump: (id: number) => void;
  onUnpin: (id: number) => void;
  onClose: () => void;
}) {
  const [pins, setPins] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchPins(channelId)
      .then((list) => {
        if (!alive) return;
        setPins(list);
        setError(null);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : "Não foi possível carregar as fixadas.");
      });
    return () => {
      alive = false;
    };
  }, [channelId, rev]);

  return (
    <div role="dialog" aria-label="Mensagens fixadas" className="ui-pop panel absolute right-2 top-full z-30 mt-1 w-[min(22rem,calc(100%-1rem))] origin-top-right rounded-xl bg-surface-700">
      <div className="flex items-center gap-2 border-b border-surface-600/60 px-3 py-2">
        <PinIcon className="h-4 w-4 text-accent" />
        <h3 className="flex-1 text-sm font-semibold">Mensagens fixadas</h3>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded px-1.5 text-lg leading-none text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
          ×
        </button>
      </div>
      <div className="max-h-72 overflow-y-auto p-1.5">
        {error ? (
          <p role="alert" className="px-2 py-3 text-center text-xs text-red-400">
            {error}
          </p>
        ) : pins === null ? (
          <p className="px-2 py-3 text-center text-xs text-gray-400">Carregando...</p>
        ) : pins.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-gray-400">Nada fixado ainda. Use o alfinete na barra de uma mensagem.</p>
        ) : (
          <ul className="space-y-1">
            {pins.map((m) => (
              <li key={m.id} className="rounded-lg bg-surface-800/60 px-2.5 py-2">
                <p className="flex items-baseline gap-2 text-xs">
                  <span className="truncate font-semibold text-gray-200">{m.authorName}</span>
                  <time className="shrink-0 text-gray-500" dateTime={new Date(m.createdAt).toISOString()}>
                    {formatMessageTime(m.createdAt)}
                  </time>
                </p>
                <p className="mt-0.5 break-words text-sm text-gray-100">{summary(m)}</p>
                <div className="mt-1.5 flex gap-1.5 text-xs">
                  <button type="button" onClick={() => onJump(m.id)} className="rounded bg-surface-600 px-2 py-0.5 text-gray-100 outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent">
                    Ir até a mensagem
                  </button>
                  {canPin && (
                    <button type="button" onClick={() => onUnpin(m.id)} className="rounded px-2 py-0.5 text-gray-400 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
                      Desafixar
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
