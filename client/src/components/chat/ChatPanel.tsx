import { useClosing } from "../../hooks/useClosing";
import SkeletonRows from "../Skeleton";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useChannelChat, useChat, useChatConnection } from "../../hooks/useChat";
import type { ChatMessage } from "../../lib/api";
import { continuesGroup, formatMessageTime } from "../../lib/chat/format";
import Avatar from "../Avatar";
import Badge from "../Badge";
import ConfirmButton from "../groups/ConfirmButton";
import { SendIcon } from "../icons";
import MessageText from "./MessageText";

/** Espelha o limite do servidor (server/src/chat/chat.ts). */
export const MAX_CHARS = 2000;

interface ChatPanelProps {
  channelId: string;
  channelName: string;
  groupName: string;
  /** "#" nos canais, "@" nas mensagens diretas. */
  prefix?: "#" | "@";
  /** Pode apagar a mensagem de `authorId` (Comandante/Oficial com nível maior; o servidor confere). Sem isto, só as próprias. */
  canModerate?: (authorId: string) => boolean;
  selfId: string;
  /** Sem isto, o chat não tem botão de fechar (é o chat fixo da área principal do lobby). */
  onClose?: () => void;
  closeLabel?: string;
  /** "side" = coluna ao lado da chamada; "full" = ocupa a área principal. */
  layout: "side" | "full";
}

function Row({
  message,
  grouped,
  mine,
  canDelete,
  onDelete,
}: {
  message: ChatMessage;
  grouped: boolean;
  mine: boolean;
  canDelete: boolean;
  onDelete: () => void;
}) {
  return (
    <li className={`group relative flex gap-3 rounded-lg px-2 hover:bg-surface-700/50 ${grouped ? "py-0.5" : "mt-3 py-1"}`}>
      {grouped ? (
        <span className="w-9 shrink-0 select-none pt-1 text-right text-[10px] leading-5 text-gray-500 opacity-0 group-hover:opacity-100">
          {formatMessageTime(message.createdAt).split(" ").pop()}
        </span>
      ) : (
        <Avatar avatar={message.avatar} name={message.authorName} frame={message.frame} className="mt-0.5 h-9 w-9 text-sm" />
      )}
      <div className="min-w-0 flex-1">
        {!grouped && (
          <p className="flex items-baseline gap-2">
            <span className={`truncate text-sm font-semibold ${mine ? "text-accent-hover" : ""}`}>{message.authorName}</span>
            <Badge badge={message.badge} compact />
            <time dateTime={new Date(message.createdAt).toISOString()} className="shrink-0 text-xs text-gray-400">
              {formatMessageTime(message.createdAt)}
            </time>
          </p>
        )}
        <MessageText text={message.body} />
      </div>
      {canDelete && (
        <span className="absolute right-1 top-0 hidden rounded-md bg-surface-800 group-focus-within:block group-hover:block [@media(hover:none)]:block">
          <ConfirmButton label="Apagar" confirmLabel="Apagar mesmo?" onConfirm={onDelete} />
        </span>
      )}
    </li>
  );
}

/** O chat de texto de um canal: histórico, mensagens ao vivo e a caixa para escrever. */
export default function ChatPanel({ channelId, channelName, groupName, prefix = "#", canModerate, selfId, onClose, closeLabel, layout }: ChatPanelProps) {
  const { store, ensureLoaded, loadMore, send, remove } = useChat();
  const chat = useChannelChat(channelId);
  const connection = useChatConnection();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newBelow, setNewBelow] = useState(false);

  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stickToBottom = useRef(true);
  const lastSeenId = useRef<number | null>(null);
  const heightBeforeOlder = useRef<number | null>(null);
  const firstId = useRef<number | null>(null);

  // Este chat é o que está na tela: o que chegar nele conta como lido.
  useEffect(() => {
    ensureLoaded(channelId);
    store.setActive(channelId);
    return () => store.setActive(null);
  }, [channelId, ensureLoaded, store]);

  const { messages } = chat;
  const lastId = messages.length > 0 ? messages[messages.length - 1].id : null;
  const firstMessageId = messages.length > 0 ? messages[0].id : null;

  // Posição da rolagem: cola no fim quando entra mensagem nova (se já estava no fim ou fui eu que escrevi);
  // ao carregar histórico antigo, mantém o que a pessoa estava lendo no mesmo lugar.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;

    if (heightBeforeOlder.current !== null && firstMessageId !== firstId.current) {
      el.scrollTop += el.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
    } else if (lastId !== lastSeenId.current) {
      const mine = messages.length > 0 && messages[messages.length - 1].authorId === selfId;
      if (stickToBottom.current || mine || lastSeenId.current === null) {
        el.scrollTop = el.scrollHeight;
        setNewBelow(false);
      } else {
        setNewBelow(true);
      }
    }
    firstId.current = firstMessageId;
    lastSeenId.current = lastId;
  }, [lastId, firstMessageId, messages, selfId]);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stickToBottom.current = nearBottom;
    if (nearBottom) setNewBelow(false);
  }

  function showOlder() {
    const el = scroller.current;
    if (el) heightBeforeOlder.current = el.scrollHeight;
    void loadMore(channelId);
  }

  async function submit() {
    const body = draft.trim();
    if (!body || sending) return;
    if (body.length > MAX_CHARS) {
      setError(`A mensagem passa de ${MAX_CHARS} caracteres.`);
      return;
    }
    setSending(true);
    setError(null);
    try {
      await send(channelId, body);
      setDraft("");
      stickToBottom.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar a mensagem.");
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }

  // A conversa tem superfície própria e sólida (a cor vem do tema): o fundo da tela nunca vaza por trás do texto.
  const remaining = MAX_CHARS - draft.length;
  const closing = useClosing(onClose ?? (() => undefined));
  const frame =
    layout === "side"
      ? "h-[45%] w-full shrink-0 md:order-1 md:h-auto md:min-w-0 md:flex-1"
      : "min-w-0 flex-1";

  return (
    <section data-state={closing.state} aria-label={`Chat de ${channelName}`} className={`ui-rise flex min-h-0 flex-col overflow-hidden rounded-2xl bg-surface-800 panel ${frame}`}>
      <header className="flex items-center gap-2 border-b border-surface-600/60 bg-surface-700 px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{prefix} {channelName}</h2>
          <p className="truncate text-xs text-gray-400">{groupName}</p>
        </div>
        {connection !== "online" && (
          <span role="status" className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300">
            {connection === "connecting" ? "Conectando..." : "Reconectando..."}
          </span>
        )}
        {onClose && (
          <button
            type="button"
            onClick={closing.close}
            className="shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium text-gray-300 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
          >
            {closeLabel ?? "Fechar chat"}
          </button>
        )}
      </header>

      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className="h-full overflow-y-auto px-2 py-2">
          {chat.hasMore && (
            <div className="mb-2 flex justify-center">
              <button
                type="button"
                disabled={chat.loadingMore}
                onClick={showOlder}
                className="rounded-full bg-surface-700 px-3 py-1 text-xs text-gray-300 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60"
              >
                {chat.loadingMore ? "Carregando..." : "Mostrar mensagens mais antigas"}
              </button>
            </div>
          )}

          {chat.status === "loading" || chat.status === "idle" ? (
            <div className="py-6">
              <SkeletonRows count={5} label="Carregando mensagens..." />
            </div>
          ) : chat.status === "error" && messages.length === 0 ? (
            <div className="space-y-2 py-8 text-center text-sm">
              <p className="text-red-400">{chat.error}</p>
              <button type="button" onClick={() => ensureLoaded(channelId)} className="rounded-lg bg-surface-600 px-3 py-1.5 text-gray-100 hover:bg-surface-600/70">
                Tentar de novo
              </button>
            </div>
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-400">Ainda não tem conversa aqui. Mande a primeira mensagem!</p>
          ) : (
            <ol role="log" aria-live="polite" aria-label={`Mensagens de ${channelName}`}>
              {messages.map((message, i) => (
                <Row
                  key={message.id}
                  message={message}
                  grouped={continuesGroup(messages[i - 1], message)}
                  mine={message.authorId === selfId}
                  canDelete={message.authorId === selfId || (canModerate?.(message.authorId) ?? false)}
                  onDelete={() => void remove(channelId, message.id).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível apagar."))}
                />
              ))}
            </ol>
          )}
        </div>

        {newBelow && (
          <button
            type="button"
            onClick={() => {
              const el = scroller.current;
              if (el) el.scrollTop = el.scrollHeight;
              setNewBelow(false);
            }}
            className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-surface-900 shadow-lg outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-white"
          >
            Novas mensagens ↓
          </button>
        )}
      </div>

      <form
        className="border-t border-surface-600/60 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {error && (
          <p role="alert" className="mb-1.5 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
            {error}
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={input}
            value={draft}
            rows={1}
            maxLength={MAX_CHARS + 200}
            aria-label={`Mensagem para ${prefix} ${channelName}`}
            placeholder={`Mensagem para ${prefix} ${channelName}`}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              // Enter envia; Shift+Enter quebra a linha. Durante a composição (acentos, japonês...) Enter só confirma o texto.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            className="max-h-32 min-h-[2.5rem] flex-1 resize-none rounded-xl bg-surface-700 px-3 py-2 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent"
            style={{ height: `${Math.min(8, Math.max(2.5, 1.25 * (draft.split("\n").length) + 1.25))}rem` }}
          />
          <button
            type="submit"
            disabled={sending || draft.trim().length === 0 || remaining < 0}
            aria-label="Enviar mensagem"
            title="Enviar (Enter)"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SendIcon className="h-4 w-4" />
          </button>
        </div>
        {remaining <= 200 && (
          <p className={`mt-1 text-right text-xs ${remaining < 0 ? "text-red-400" : "text-gray-400"}`}>
            {draft.length}/{MAX_CHARS}
          </p>
        )}
      </form>
    </section>
  );
}
