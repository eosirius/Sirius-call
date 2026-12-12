import { useClosing } from "../../hooks/useClosing";
import { uiMotionEnabled } from "../../lib/motion/ui";
import SkeletonRows from "../Skeleton";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useChannelChat, useChat, useChatConnection } from "../../hooks/useChat";
import type { ChatMessage, ChatReply } from "../../lib/api";
import { continuesGroup, formatMessageTime } from "../../lib/chat/format";
import Avatar from "../Avatar";
import Badge from "../Badge";
import ConfirmButton from "../groups/ConfirmButton";
import { CameraIcon, PaperclipIcon, PlayIcon, ReplyIcon, SendIcon, SmileIcon } from "../icons";
import Presence from "../Presence";
import CameraCaptureDialog from "./CameraCaptureDialog";
import { useSettings } from "../../hooks/useSettings";
import MessageSticker from "./MessageSticker";
import EmojiStickerPicker from "./EmojiStickerPicker";
import MessageMedia from "./MessageMedia";
import MessageText from "./MessageText";
import MessageReactions, { QUICK_REACTIONS } from "./MessageReactions";
import ReactionPicker from "./ReactionPicker";
import ReplyQuote, { replySummary } from "./ReplyQuote";
import { useMediaLimits } from "../../hooks/useMediaLimits";
import { ACCEPT, classifyFile, formatSize, prepareImage, readVideoSize, sizeError, UNSUPPORTED, type PreparedMedia } from "../../lib/chat/media";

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
  /** Aviso fixo acima da caixa de texto (solicitação de mensagem: pendente, recusada...). */
  notice?: ReactNode;
  /** Botões extras no cabeçalho (ex.: "Ligar" nas conversas diretas). */
  headerExtra?: ReactNode;
  /**
   * "text-only": só texto (sem foto, vídeo nem figurinha), como na solicitação de mensagem pendente.
   * "blocked": não dá para escrever (o aviso explica); a caixa some.
   */
  restriction?: "text-only" | "blocked";
}

/** O resumo de uma mensagem para citar numa resposta. */
function replyOfMessage(message: ChatMessage): ChatReply {
  const oneLine = message.body.replace(/\s+/g, " ").trim();
  return {
    id: message.id,
    authorId: message.authorId,
    authorName: message.authorName,
    preview: oneLine.length > 100 ? `${oneLine.slice(0, 99)}…` : oneLine,
    kind: message.sticker ? "sticker" : message.attachment ? (message.attachment.kind === "video" ? "video" : "photo") : "text",
  };
}

function Row({
  message,
  grouped,
  mine,
  selfId,
  canDelete,
  canReact,
  highlighted,
  onDelete,
  onReply,
  onReact,
  onJump,
}: {
  message: ChatMessage;
  grouped: boolean;
  mine: boolean;
  selfId: string;
  canDelete: boolean;
  canReact: boolean;
  highlighted: boolean;
  onDelete: () => void;
  onReply: () => void;
  onReact: (emoji: string, on: boolean) => void;
  onJump: (id: number) => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // O seletor de reação fecha com Esc ou clicando fora.
  useEffect(() => {
    if (!pickerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPickerOpen(false);
    }
    function onDown(e: PointerEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setPickerOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [pickerOpen]);

  function pick(emoji: string) {
    const has = (message.reactions ?? []).find((r) => r.emoji === emoji)?.users.includes(selfId) ?? false;
    setPickerOpen(false);
    setMore(false);
    onReact(emoji, !has);
  }

  const side = mine ? "items-end" : "items-start";
  const hasBubble = message.body.length > 0;
  const quote = message.replyTo ? <ReplyQuote reply={message.replyTo} mine={mine} onJump={onJump} /> : null;
  const bubble = mine ? "rounded-2xl rounded-tr-md bg-accent/15" : "rounded-2xl rounded-tl-md bg-surface-700";

  return (
    <li
      data-mid={message.id}
      className={`group relative flex gap-2 rounded-lg px-2 transition-colors ${mine ? "flex-row-reverse" : ""} ${grouped ? "py-0.5" : "mt-3 py-1"} ${highlighted ? "bg-accent/15" : "hover:bg-surface-700/40"}`}
    >
      {!mine &&
        (grouped ? (
          <span className="w-9 shrink-0 select-none pt-1 text-right text-[10px] leading-5 text-gray-500 opacity-0 group-hover:opacity-100">
            {formatMessageTime(message.createdAt).split(" ").pop()}
          </span>
        ) : (
          <Avatar avatar={message.avatar} name={message.authorName} frame={message.frame} className="mt-0.5 h-9 w-9 text-sm" />
        ))}
      <div className={`flex min-w-0 max-w-[85%] flex-col ${side}`}>
        {!grouped && (
          <p className={`mb-0.5 flex items-baseline gap-2 ${mine ? "flex-row-reverse" : ""}`}>
            {!mine && <span className="truncate text-sm font-semibold">{message.authorName}</span>}
            {!mine && <Badge badge={message.badge} compact />}
            <time dateTime={new Date(message.createdAt).toISOString()} className="shrink-0 text-xs text-gray-400">
              {formatMessageTime(message.createdAt)}
            </time>
          </p>
        )}
        {quote && !hasBubble && <div className="w-full max-w-xs">{quote}</div>}
        {message.sticker && <MessageSticker id={message.sticker} />}
        {message.attachment && <MessageMedia attachment={message.attachment} />}
        {hasBubble && (
          <div className={`min-w-0 max-w-full px-3 py-1.5 ${bubble}`}>
            {quote}
            <MessageText text={message.body} />
          </div>
        )}
        <MessageReactions reactions={message.reactions ?? []} selfId={selfId} align={mine ? "end" : "start"} onToggle={(emoji, on) => onReact(emoji, on)} />
      </div>
      <div
        ref={box}
        className={`absolute -top-3 right-2 z-10 ${pickerOpen ? "block" : "hidden group-focus-within:block group-hover:block [@media(hover:none)]:block"}`}
      >
        <span className="flex items-center gap-0.5 rounded-md bg-surface-800 p-0.5 shadow-lg ring-1 ring-surface-600/70">
          {canReact && (
            <button
              type="button"
              onClick={() => {
                setPickerOpen((open) => !open);
                setMore(false);
              }}
              aria-label="Reagir com emoji"
              aria-expanded={pickerOpen}
              title="Reagir"
              className="rounded px-1.5 py-1 text-gray-400 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              <SmileIcon className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onReply}
            aria-label="Responder"
            title="Responder"
            className="rounded px-1.5 py-1 text-gray-400 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ReplyIcon className="h-4 w-4" />
          </button>
          {canDelete && <ConfirmButton label="Apagar" confirmLabel="Apagar mesmo?" onConfirm={onDelete} />}
        </span>
        <Presence show={pickerOpen}>
          <div className="ui-pop absolute right-0 top-full z-20 mt-1 origin-top-right">
            {more ? (
              <ReactionPicker onPick={pick} />
            ) : (
              <div role="menu" aria-label="Reações rápidas" className="flex items-center gap-0.5 rounded-full bg-surface-700 p-1 panel">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    role="menuitem"
                    onClick={() => pick(emoji)}
                    aria-label={`Reagir com ${emoji}`}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-xl leading-none outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {emoji}
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => setMore(true)}
                  aria-label="Mais emojis"
                  title="Mais emojis"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-lg font-semibold text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                >
                  +
                </button>
              </div>
            )}
          </div>
        </Presence>
      </div>
    </li>
  );
}

/** O chat de texto de um canal: histórico, mensagens ao vivo e a caixa para escrever. */
export default function ChatPanel({ channelId, channelName, groupName, prefix = "#", canModerate, selfId, onClose, closeLabel, layout, notice, restriction, headerExtra }: ChatPanelProps) {
  const { store, ensureLoaded, loadMore, send, sendSticker, sendMedia, remove, react } = useChat();
  const limits = useMediaLimits();
  const { devices } = useSettings();
  const chat = useChannelChat(channelId);
  const connection = useChatConnection();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newBelow, setNewBelow] = useState(false);
  // Foto ou vídeo escolhido, esperando o envio (com a legenda que estiver no campo de texto).
  const [staged, setStaged] = useState<(PreparedMedia & { name: string; previewUrl: string }) | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  // A janelinha da câmera (tirar foto na hora).
  const [cameraOpen, setCameraOpen] = useState(false);
  const canUseCamera = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  // Resposta em andamento (a mensagem que será citada) e a mensagem que acabou de ser aberta pela citação.
  const [replyTo, setReplyTo] = useState<ChatReply | null>(null);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const [jumpNote, setJumpNote] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const textOnly = restriction === "text-only";
  const blocked = restriction === "blocked";
  const fileInput = useRef<HTMLInputElement>(null);
  const pickerBox = useRef<HTMLDivElement>(null);
  const stagedUrl = useRef<string | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stickToBottom = useRef(true);
  const lastSeenId = useRef<number | null>(null);
  const heightBeforeOlder = useRef<number | null>(null);
  const firstId = useRef<number | null>(null);

  // Trocar de conversa descarta a resposta que estava sendo escrita.
  useEffect(() => {
    setReplyTo(null);
    setHighlightId(null);
    setJumpNote(null);
  }, [channelId]);
  useEffect(() => () => clearTimeout(highlightTimer.current), []);

  // Este chat é o que está na tela: o que chegar nele conta como lido.
  useEffect(() => {
    ensureLoaded(channelId);
    store.setActive(channelId);
    return () => store.setActive(null);
  }, [channelId, ensureLoaded, store]);

  const { messages } = chat;

  // A mensagem que eu ia responder foi apagada: a resposta é descartada.
  useEffect(() => {
    if (replyTo && chat.status === "ready" && !messages.some((m) => m.id === replyTo.id)) setReplyTo(null);
  }, [replyTo, messages, chat.status]);

  /** Rola até a mensagem citada e a destaca por um instante; se ela não está carregada, avisa. */
  function jumpTo(id: number) {
    const target = scroller.current?.querySelector<HTMLElement>(`[data-mid="${id}"]`);
    clearTimeout(highlightTimer.current);
    if (!target) {
      setJumpNote("Essa mensagem é antiga demais ou foi apagada.");
      highlightTimer.current = setTimeout(() => setJumpNote(null), 3500);
      return;
    }
    setJumpNote(null);
    target.scrollIntoView({ block: "center", behavior: uiMotionEnabled() ? "smooth" : "auto" });
    setHighlightId(id);
    highlightTimer.current = setTimeout(() => setHighlightId(null), 1600);
  }

  function startReply(message: ChatMessage) {
    setReplyTo(replyOfMessage(message));
    input.current?.focus();
  }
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

  /** Libera a prévia (o endereço temporário do arquivo escolhido). */
  function dropStaged() {
    if (stagedUrl.current) URL.revokeObjectURL(stagedUrl.current);
    stagedUrl.current = null;
    setStaged(null);
    setProgress(null);
  }

  // Ao sair do chat (ou trocar de canal), a prévia pendente é liberada.
  useEffect(
    () => () => {
      if (stagedUrl.current) URL.revokeObjectURL(stagedUrl.current);
    },
    []
  );

  /** Confere o arquivo (tipo e tamanho, com os mesmos limites do servidor) e o deixa pronto para enviar. */
  async function stageFile(file: File): Promise<(PreparedMedia & { name: string; previewUrl: string }) | null> {
    setError(null);
    const kind = classifyFile(file);
    if (!kind) {
      setError(UNSUPPORTED);
      return null;
    }
    // Barra antes de mexer no arquivo: um vídeo enorme nem chega a subir.
    const early = sizeError(kind === "video" ? "video" : "image", kind === "video" ? file.size : Math.min(file.size, limits.imageMaxBytes), limits);
    if (kind === "video" && early) {
      setError(early);
      return null;
    }
    let prepared: PreparedMedia;
    if (kind === "video") {
      const size = await readVideoSize(file);
      prepared = { blob: file, kind: "video", width: size?.width, height: size?.height };
    } else if (kind === "gif") {
      prepared = { blob: file, kind: "image" };
    } else {
      prepared = await prepareImage(file);
    }
    const tooBig = sizeError(prepared.kind, prepared.blob.size, limits);
    if (tooBig) {
      setError(tooBig);
      return null;
    }
    if (stagedUrl.current) URL.revokeObjectURL(stagedUrl.current);
    const previewUrl = URL.createObjectURL(prepared.blob);
    stagedUrl.current = previewUrl;
    const item = { ...prepared, name: file.name, previewUrl };
    setStaged(item);
    input.current?.focus();
    return item;
  }

  /** A foto tirada na câmera: vai para a prévia do chat (para pôr legenda) ou, no envio rápido, sai na hora. */
  async function takePhoto(file: File, sendNow: boolean) {
    const item = await stageFile(file);
    if (item && sendNow) await submit(item);
  }

  function pickFiles(files: FileList | File[] | null | undefined) {
    const file = files?.[0];
    if (file) void stageFile(file);
  }

  async function submit(media: (PreparedMedia & { name: string; previewUrl: string }) | null = staged) {
    const body = draft.trim();
    if ((!body && !media) || sending) return;
    if (body.length > MAX_CHARS) {
      setError(`A mensagem passa de ${MAX_CHARS} caracteres.`);
      return;
    }
    setSending(true);
    setError(null);
    try {
      if (media) {
        setProgress(0);
        await sendMedia(channelId, media.blob, { caption: body, width: media.width, height: media.height, onProgress: setProgress, replyTo: replyTo?.id });
        dropStaged();
      } else {
        await send(channelId, body, replyTo?.id);
      }
      setReplyTo(null);
      setDraft("");
      stickToBottom.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar a mensagem.");
      setProgress(null);
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }

  async function submitSticker(id: string) {
    if (sending) return;
    if (textOnly) {
      setError("Figurinhas só depois de a pessoa aceitar a solicitação de mensagem.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendSticker(channelId, id, replyTo?.id);
      setReplyTo(null);
      stickToBottom.current = true;
      setPickerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar a figurinha.");
    } finally {
      setSending(false);
    }
  }

  /** Põe o emoji no texto, na posição do cursor. */
  function insertEmoji(emoji: string) {
    const el = input.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    setDraft(next);
    if (error) setError(null);
    window.requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  }

  // O seletor fecha com Esc ou clicando fora dele.
  useEffect(() => {
    if (!pickerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setPickerOpen(false);
    }
    function onDown(e: PointerEvent) {
      if (pickerBox.current && !pickerBox.current.contains(e.target as Node)) setPickerOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [pickerOpen]);

  // A conversa tem superfície própria e sólida (a cor vem do tema): o fundo da tela nunca vaza por trás do texto.
  const remaining = MAX_CHARS - draft.length;
  const closing = useClosing(onClose ?? (() => undefined));
  const frame =
    layout === "side"
      ? "h-[45%] w-full shrink-0 md:order-1 md:h-auto md:min-w-0 md:flex-1"
      : "min-w-0 flex-1";

  return (
    <section
      data-state={closing.state}
      aria-label={`Chat de ${channelName}`}
      className={`ui-rise relative flex min-h-0 flex-col overflow-hidden rounded-2xl bg-surface-800 panel ${frame}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        pickFiles(e.dataTransfer.files);
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-surface-900/70 text-sm font-semibold text-accent">
          Solte a foto ou o vídeo aqui
        </div>
      )}
      <header className="flex items-center gap-2 border-b border-surface-600/60 bg-surface-700 px-3 py-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{prefix} {channelName}</h2>
          <p className="truncate text-xs text-gray-400">{groupName}</p>
        </div>
        {headerExtra}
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
                  selfId={selfId}
                  canReact={restriction !== "blocked"}
                  highlighted={highlightId === message.id}
                  onReply={() => startReply(message)}
                  onJump={jumpTo}
                  onReact={(emoji, on) => void react(channelId, message.id, emoji, on).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível reagir."))}
                  canDelete={message.authorId === selfId || (canModerate?.(message.authorId) ?? false)}
                  onDelete={() => void remove(channelId, message.id).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível apagar."))}
                />
              ))}
            </ol>
          )}
        </div>

        {jumpNote && (
          <p role="status" className="ui-backdrop absolute left-1/2 top-2 -translate-x-1/2 rounded-full bg-surface-700 px-3 py-1 text-xs text-gray-200 shadow-lg ring-1 ring-surface-600">
            {jumpNote}
          </p>
        )}
        {newBelow && (
          <button
            type="button"
            onClick={() => {
              const el = scroller.current;
              if (el) el.scrollTop = el.scrollHeight;
              setNewBelow(false);
            }}
            className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-surface-900 shadow-lg outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
          >
            Novas mensagens ↓
          </button>
        )}
      </div>

      {blocked && notice && <div className="border-t border-surface-600/60 p-2">{notice}</div>}
      {!blocked && (
      <form
        className="relative border-t border-surface-600/60 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {notice && <div className="mb-2">{notice}</div>}
        {error && (
          <p role="alert" className="mb-1.5 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
            {error}
          </p>
        )}
        {replyTo && (
          <div className="mb-2 flex items-center gap-2 rounded-xl bg-surface-700 px-3 py-1.5">
            <ReplyIcon className="h-4 w-4 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-gray-200">Respondendo a {replyTo.authorId === selfId ? "você" : replyTo.authorName}</span>
              <span className="block truncate text-xs text-gray-400">{replySummary(replyTo)}</span>
            </span>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancelar resposta"
              title="Cancelar resposta (Esc)"
              className="shrink-0 rounded-lg px-2 py-1 text-lg leading-none text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              ×
            </button>
          </div>
        )}
        {staged && (
          <div className="mb-2 flex items-center gap-3 rounded-xl bg-surface-700 p-2">
            <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-800">
              {staged.kind === "image" ? (
                <img src={staged.previewUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <>
                  <video src={staged.previewUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                  <PlayIcon className="absolute h-5 w-5 text-white drop-shadow" />
                </>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{staged.name}</span>
              <span className="block text-xs text-gray-400">
                {staged.kind === "video" ? "Vídeo" : "Foto"} · {formatSize(staged.blob.size)}
                {" "}(limite: {formatSize(staged.kind === "video" ? limits.videoMaxBytes : limits.imageMaxBytes)})
              </span>
              {progress !== null && (
                <span role="progressbar" aria-label="Enviando" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-600">
                  <span className="block h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${Math.round(progress * 100)}%` }} />
                </span>
              )}
            </span>
            <button
              type="button"
              onClick={dropStaged}
              disabled={sending}
              aria-label="Tirar o arquivo"
              title="Tirar o arquivo"
              className="shrink-0 rounded-lg px-2 py-1 text-lg leading-none text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              ×
            </button>
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            pickFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div ref={pickerBox} className="absolute bottom-full right-2 z-20 mb-1">
          <Presence show={pickerOpen}>
            <div className="ui-pop-up origin-bottom-right">
              <EmojiStickerPicker onEmoji={insertEmoji} onSticker={(id) => void submitSticker(id)} busy={sending} />
            </div>
          </Presence>
        </div>
        <div className="flex items-end gap-2">
          {!textOnly && (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={sending}
            aria-label="Anexar foto ou vídeo"
            title={`Anexar foto (até ${formatSize(limits.imageMaxBytes)}) ou vídeo (até ${formatSize(limits.videoMaxBytes)})`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-700 text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
          >
            <PaperclipIcon className="h-5 w-5" />
          </button>
          )}
          {!textOnly && canUseCamera && (
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              disabled={sending}
              aria-label="Tirar foto com a câmera"
              title="Tirar foto com a câmera"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-700 text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
            >
              <CameraIcon className="h-5 w-5" />
            </button>
          )}
          <textarea
            ref={input}
            value={draft}
            rows={1}
            maxLength={MAX_CHARS + 200}
            aria-label={`Mensagem para ${prefix} ${channelName}`}
            placeholder={staged ? "Legenda (opcional)" : `Mensagem para ${prefix} ${channelName}`}
            onPaste={(e) => {
              // Colar uma imagem (print, foto copiada) anexa o arquivo.
              const file = Array.from(e.clipboardData.files as ArrayLike<File>).find((f) => classifyFile(f) !== null);
              if (file) {
                e.preventDefault();
                void stageFile(file);
              }
            }}
            onChange={(e) => {
              setDraft(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              // Enter envia; Shift+Enter quebra a linha. Durante a composição (acentos, japonês...) Enter só confirma o texto.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              } else if (e.key === "Escape" && replyTo) {
                setReplyTo(null);
              }
            }}
            className="max-h-32 min-h-[2.5rem] flex-1 resize-none rounded-xl bg-surface-700 px-3 py-2 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-accent"
            style={{ height: `${Math.min(8, Math.max(2.5, 1.25 * (draft.split("\n").length) + 1.25))}rem` }}
          />
          <button
            type="button"
            onClick={() => setPickerOpen((open) => !open)}
            aria-label="Emojis e figurinhas"
            aria-expanded={pickerOpen}
            title="Emojis e figurinhas"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent ${pickerOpen ? "bg-surface-600 text-ink" : "bg-surface-700 text-gray-300"}`}
          >
            <SmileIcon className="h-5 w-5" />
          </button>
          <button
            type="submit"
            disabled={sending || (draft.trim().length === 0 && !staged) || remaining < 0}
            aria-label="Enviar mensagem"
            title="Enviar (Enter)"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-not-allowed disabled:opacity-40"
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
      )}
      {cameraOpen && <CameraCaptureDialog deviceId={devices.videoinput} onClose={() => setCameraOpen(false)} onPhoto={(file, sendNow) => void takePhoto(file, sendNow)} />}
    </section>
  );
}
