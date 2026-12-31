import { useClosing } from "../../hooks/useClosing";
import { uiMotionEnabled } from "../../lib/motion/ui";
import SkeletonRows from "../Skeleton";
import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type TouchEvent as ReactTouchEvent, type ReactNode } from "react";
import { useAuth } from "../../hooks/useAuth";
import { copyText } from "../../lib/clipboard";
import { remindConfirmation, remindDelay, remindText, type RemindChoice } from "../../lib/chat/remindMessage";
import { GalleryContext } from "../../contexts/galleryContext";
import { galleryOf } from "../../lib/chat/gallery";
import { collapseLabel, isLongMessage } from "../../lib/chat/collapse";
import { canStartSwipe, shouldReply, swipeOffset } from "../../lib/chat/swipeReply";
import { sendHint, sendsMessage, useSendMode } from "../../lib/chat/sendKey";
import { markerForKey, toggleMarker, type Marker } from "../../lib/chat/wrapSelection";
import { hasNewMention, markMentionsSeen, useMentionsSeen } from "../../lib/chat/mentionsSeen";
import { mentionTarget } from "../../lib/chat/mentionsInbox";
import { keepNativeMenu, messageMenuItems, type MessageAction } from "../../lib/chat/messageMenu";
import { buildMessageLink } from "../../lib/chat/messageLink";
import { useDraft } from "../../hooks/useDraft";
import { getReadMarker, setReadMarker, unreadDividerId } from "../../lib/chat/readMarker";
import { savedKey, toggleSaved, useSaved } from "../../lib/chat/saved";
import { useChannelChat, useChat, useChatConnection, useJumpRequest, useTyping } from "../../hooks/useChat";
import { useMentionCandidates, type MentionCandidate } from "../../hooks/useMentionCandidates";
import { ApiError, cancelReminder, createChatThread, createReminder, HELD_STATUS, sendTyping, type ChatMessage, type ChatReply, type Group, type ReminderCommandResponse, type ReminderView, type UpcomingEvent } from "../../lib/api";
import { createdNotice } from "../../lib/reminders";
import { isThreadArchived, repliesLabel, threadKey } from "../../lib/chat/threads";
import { can, nameColorClass } from "../../lib/roles";
import { continuesGroup, dayLabel, formatMessageTime, startsNewDay } from "../../lib/chat/format";
import { canEditMessage, lastEditableId, opensLastEdit } from "../../lib/chat/editShortcut";
import Avatar from "../Avatar";
import Badge from "../Badge";
import ConfirmButton from "../groups/ConfirmButton";
import { AtSignIcon, BookmarkIcon, CameraIcon, CopyIcon, PaperclipIcon, PencilIcon, PinIcon, PlayIcon, ReplyIcon, SendIcon, SmileIcon, ThreadIcon } from "../icons";
import Presence from "../Presence";
import CameraCaptureDialog from "./CameraCaptureDialog";
import { useSettings } from "../../hooks/useSettings";
import MessageSticker from "./MessageSticker";
import EmojiStickerPicker from "./EmojiStickerPicker";
import MessageMedia from "./MessageMedia";
import MessageText from "./MessageText";
import MentionPicker from "./MentionPicker";
import EmojiSuggest from "./EmojiSuggest";
import { applyShortcode, shortcodeAt, suggestEmojis } from "../../lib/emoji/shortcode";
import CommandPicker from "./CommandPicker";

// Enquete e lista de lembretes só são baixadas quando aparecem pela primeira vez.
const PollMessage = lazy(() => import("./PollMessage"));
const RemindersDialog = lazy(() => import("./RemindersDialog"));
const EventMessage = lazy(() => import("./EventMessage"));
const EventsDialog = lazy(() => import("./EventsDialog"));
const SavedMessages = lazy(() => import("./SavedMessages"));
const MentionsInbox = lazy(() => import("./MentionsInbox"));
import { commandQuery, matchCommands, type SlashCommand } from "../../lib/chat/commands";
import PinnedPanel from "./PinnedPanel";
import { SlowmodeNotice, TimeoutNotice } from "./ModerationNotices";
import ThreadList from "./ThreadList";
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
  /** Pode fixar e desafixar mensagens neste canal (quem modera a constelação; nas conversas diretas, amigos). O servidor confere. */
  canPin?: boolean;
  /** A constelação do canal: de lá vêm os nomes para o @ (nas conversas diretas não há menções). */
  groupId?: string;
  /** A constelação do canal (cargos e permissões: quem não pode escrever, anexar ou reagir tem esses botões desligados; menções de cargo). Ausente nas conversas diretas. */
  group?: Group | null;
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
  /**
   * Tópicos (threads): com isto, as mensagens ganham "Criar/Abrir tópico" e o cabeçalho ganha a lista de tópicos. Quem abre o
   * painel do tópico é quem usa o chat. Conversas diretas não passam (não há tópico nelas).
   */
  onOpenThread?: (threadId: number) => void;
  /** Este chat é o de um tópico: as mensagens são as respostas dele (id da mensagem de origem). */
  threadId?: number;
  /** Só num tópico: o cabeçalho (no lugar do nome do canal e do botão de fixadas). */
  threadHeader?: ReactNode;
  /** Só num tópico: um bloco no começo da lista (a mensagem de origem). */
  topSlot?: ReactNode;
  /** Painel por cima do chat (o painel do tópico, que desliza da direita). */
  overlay?: ReactNode;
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

// O menu do botão direito só é baixado na primeira vez que alguém o abre.
const MessageContextMenu = lazy(() => import("./MessageContextMenu"));

function Row({
  message,
  grouped,
  mine,
  selfId,
  group,
  canDelete,
  canReact,
  canPin,
  highlighted,
  onDelete,
  onReply,
  onReact,
  onJump,
  onEdit,
  onPin,
  canThread,
  inThread,
  onThread,
  saved,
  onToggleSaved,
  onRemind,
  onCopyLink,
  editRequested,
  onEditRequestHandled,
  onEditClosed,
}: {
  message: ChatMessage;
  grouped: boolean;
  mine: boolean;
  selfId: string;
  group: Group | null;
  canDelete: boolean;
  canReact: boolean;
  canPin: boolean;
  highlighted: boolean;
  /** Salva o texto novo; recusa (erro) se o servidor não aceitou. */
  onEdit: (body: string) => Promise<void>;
  onPin: (on: boolean) => void;
  onDelete: () => void;
  onReply: () => void;
  onReact: (emoji: string, on: boolean) => void;
  onJump: (id: number) => void;
  /** Mostra o botão de tópico (criar, ou abrir se já tem). */
  canThread: boolean;
  /** A mensagem está dentro do painel de um tópico (não mostra o resumo do tópico). */
  inThread: boolean;
  onThread: () => void;
  /** Está na minha lista de salvas; `onToggleSaved` ausente = não mostra o botão (convidado). */
  saved: boolean;
  onToggleSaved?: () => void;
  /** Cria um lembrete pessoal desta mensagem (menu do botão direito); ausente = o item não aparece. */
  onRemind?: (choice: RemindChoice) => void;
  /** Copia o link da mensagem; ausente = não mostra o botão (resposta de tópico). Devolve false se o navegador não deixou. */
  onCopyLink?: () => Promise<boolean>;
  /** O campo de mensagem pediu para editar esta (↑ no campo vazio). */
  editRequested: boolean;
  onEditRequestHandled: () => void;
  /** A edição terminou (salvou ou cancelou): o campo de mensagem volta a ter o foco. */
  onEditClosed: () => void;
}) {
  const [linkCopied, setLinkCopied] = useState(false);
  // Os nomes de quem reagiu só são pedidos ao servidor na primeira vez que o mouse chega numa reação (e ficam guardados um minuto).
  const [namesWanted, setNamesWanted] = useState(false);
  const reactorNames = useMentionCandidates(group?.id, selfId, namesWanted);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [expanded, setExpanded] = useState(false);
  // Deslizar para a esquerda (celular) responde: a mensagem acompanha o dedo e, se foi longe o bastante, vira uma resposta.
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const [swipeX, setSwipeX] = useState(0);
  function onTouchStart(e: ReactTouchEvent<HTMLLIElement>) {
    const t = e.touches[0];
    swipeStart.current = t && canStartSwipe(e.touches.length, editing, e.target as Element) ? { x: t.clientX, y: t.clientY } : null;
  }
  function onTouchMove(e: ReactTouchEvent<HTMLLIElement>) {
    const start = swipeStart.current;
    const t = e.touches[0];
    if (!start || !t || e.touches.length !== 1) return;
    setSwipeX(swipeOffset(t.clientX - start.x, t.clientY - start.y));
  }
  function onTouchEnd(e: ReactTouchEvent<HTMLLIElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    setSwipeX(0);
    const t = e.changedTouches[0];
    if (start && t && shouldReply(t.clientX - start.x, t.clientY - start.y)) onReply();
  }
  function onTouchCancel() {
    swipeStart.current = null;
    setSwipeX(0);
  }
  const [pickerOpen, setPickerOpen] = useState(false);
  const [more, setMore] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Edição no próprio lugar da mensagem: Enter salva, Esc cancela.
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const editBox = useRef<HTMLTextAreaElement>(null);
  const poll = message.poll ?? null;
  const event = message.event ?? null;
  const canEdit = mine && canEditMessage(message, selfId);

  useEffect(() => {
    if (!editing) return;
    const el = editBox.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollIntoView?.({ block: "nearest" });
  }, [editing]);

  function startEdit() {
    setEditText(message.body);
    setEditError(null);
    setPickerOpen(false);
    setEditing(true);
  }

  // ↑ no campo vazio: abre a edição desta mensagem (uma vez por pedido).
  useEffect(() => {
    if (!editRequested) return;
    if (canEdit && !editing) startEdit();
    onEditRequestHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editRequested]);

  // Terminou a edição (salvou ou Esc): devolve o foco ao campo de mensagem.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) onEditClosed();
    wasEditing.current = editing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  async function saveEdit() {
    const body = editText.trim();
    if (saving) return;
    if (body === message.body) {
      setEditing(false);
      return;
    }
    if (!body && !message.attachment) {
      setEditError("A mensagem não pode ficar vazia. Para tirá-la, use Apagar.");
      return;
    }
    if (body.length > MAX_CHARS) {
      setEditError(`A mensagem passa de ${MAX_CHARS} caracteres.`);
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      await onEdit(body);
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Não foi possível editar.");
    } finally {
      setSaving(false);
    }
  }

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
  const menuItems = messageMenuItems({
    hasText: message.body.length > 0 && !poll && !event,
    canCopyLink: !!onCopyLink,
    canPin,
    pinned: !!message.pinnedAt,
    canSave: !!onToggleSaved,
    saved,
    canRemind: !!onRemind,
    canThread,
    hasThread: !!message.thread,
    canEdit: canEdit && !editing,
    canDelete,
  });

  function openMenu(e: ReactMouseEvent<HTMLLIElement>) {
    // O menu é um portal: o clique direito DENTRO dele sobe pelo React até aqui, mas não está dentro da linha.
    if (editing || e.shiftKey || !e.currentTarget.contains(e.target as Node)) return;
    const selected = typeof window.getSelection === "function" ? (window.getSelection()?.toString() ?? "") : "";
    if (keepNativeMenu(e.target as Element, selected)) return;
    e.preventDefault();
    setPickerOpen(false);
    setMenuAt({ x: e.clientX, y: e.clientY });
  }

  function chooseAction(action: MessageAction) {
    setMenuAt(null);
    if (action === "reply") onReply();
    else if (action === "copy-text") void copyText(message.body);
    else if (action === "copy-link") void onCopyLink?.();
    else if (action === "pin") onPin(!message.pinnedAt);
    else if (action === "save") onToggleSaved?.();
    else if (action === "thread") onThread();
    else if (action === "remind-1h" || action === "remind-3h" || action === "remind-tomorrow") onRemind?.(action.slice("remind-".length) as RemindChoice);
    else if (action === "edit") startEdit();
    else onDelete();
  }

  const hasBubble = message.body.length > 0 && !poll && !event;
  const long = isLongMessage(message.body);
  const pinned = !!message.pinnedAt;
  const mentionsMe = (message.mentions ?? []).some((m) => m.id === selfId);
  const quote = message.replyTo ? <ReplyQuote reply={message.replyTo} mine={mine} onJump={onJump} /> : null;
  const bubble = mine ? "rounded-2xl rounded-tr-md bg-accent/15" : "rounded-2xl rounded-tl-md bg-surface-700";

  return (
    <li
      data-mid={message.id}
      onContextMenu={openMenu}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchCancel}
      style={swipeX !== 0 ? { transform: `translateX(${swipeX}px)` } : undefined}
      className={`msg-row touch-pan-y touch-pinch-zoom ${grouped ? "msg-grouped" : ""} group relative flex gap-2 rounded-lg px-2 transition-colors ${mine ? "flex-row-reverse" : ""} ${grouped ? "py-0.5" : "mt-3 py-1"} ${highlighted ? "bg-accent/15" : "hover:bg-surface-700/40"}`}
    >
      {!mine &&
        (grouped ? (
          <span className="msg-gutter w-9 shrink-0 select-none pt-1 text-right text-[10px] leading-5 text-gray-500 opacity-0 group-hover:opacity-100">
            {formatMessageTime(message.createdAt).split(" ").pop()}
          </span>
        ) : (
          <Avatar avatar={message.avatar} name={message.authorName} frame={message.frame} className="msg-avatar mt-0.5 h-9 w-9 text-sm" />
        ))}
      <div className={`flex min-w-0 max-w-[85%] flex-col ${side}`}>
        {!grouped && (
          <p className={`mb-0.5 flex items-baseline gap-2 ${mine ? "flex-row-reverse" : ""}`}>
            {!mine && <span className={`truncate text-sm font-semibold ${nameColorClass(group, message.authorId)}`}>{message.authorName}</span>}
            {!mine && <Badge badge={message.badge} compact />}
            <time dateTime={new Date(message.createdAt).toISOString()} className="shrink-0 text-xs text-gray-400">
              {formatMessageTime(message.createdAt)}
            </time>
          </p>
        )}
        {quote && !hasBubble && <div className="w-full max-w-xs">{quote}</div>}
        {pinned && (
          <span className="mb-0.5 flex items-center gap-1 text-[10px] font-medium text-accent">
            <PinIcon className="h-3 w-3" /> Fixada
          </span>
        )}
        {message.sticker && <MessageSticker id={message.sticker} />}
        {message.attachment && <MessageMedia attachment={message.attachment} />}
        {poll && (
          <Suspense fallback={<p className="msg-bubble rounded-2xl bg-surface-700 px-3 py-1.5 text-sm text-gray-200">{message.body}</p>}>
            <PollMessage message={message} poll={poll} selfId={selfId} canClose={canDelete} canVote={canReact} />
          </Suspense>
        )}
        {event && (
          <Suspense fallback={<p className="msg-bubble rounded-2xl bg-surface-700 px-3 py-1.5 text-sm text-gray-200">{message.body}</p>}>
            <EventMessage message={message} event={event} selfId={selfId} canCancel={canDelete} canAnswer={canReact} />
          </Suspense>
        )}
        {editing ? (
          <div className="w-full min-w-[14rem] max-w-full">
            <textarea
              ref={editBox}
              value={editText}
              rows={Math.min(8, Math.max(2, editText.split("\n").length))}
              maxLength={MAX_CHARS + 200}
              aria-label="Editar mensagem"
              onChange={(e) => {
                setEditText(e.target.value);
                if (editError) setEditError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void saveEdit();
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  setEditing(false);
                }
              }}
              className="block w-full resize-none rounded-xl bg-surface-700 px-3 py-2 text-sm text-gray-100 outline-none ring-1 ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent"
            />
            {editError && (
              <p role="alert" className="mt-1 text-xs text-red-400">
                {editError}
              </p>
            )}
            <p className="mt-1 flex items-center gap-2 text-[11px] text-gray-400">
              <span className="flex-1">Esc cancela · Enter salva</span>
              <button type="button" onClick={() => setEditing(false)} className="rounded px-2 py-0.5 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveEdit()}
                className="rounded bg-accent px-2 py-0.5 font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-50"
              >
                {saving ? "Salvando..." : "Salvar"}
              </button>
            </p>
          </div>
        ) : (
          hasBubble && (
            <div className={`msg-bubble min-w-0 max-w-full px-3 py-1.5 ${bubble} ${mentionsMe ? "ring-1 ring-accent/60" : ""}`}>
              {quote}
              <div data-collapsed={long && !expanded ? "true" : undefined} className={long && !expanded ? "max-h-56 overflow-hidden" : undefined}>
                <MessageText text={message.body} mentions={message.mentions} tags={message.mentionTags} group={group} selfId={selfId} />
              </div>
              {long && (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => setExpanded((open) => !open)}
                  className="mt-1 block rounded text-xs font-semibold text-accent outline-none hover:underline focus-visible:ring-2 focus-visible:ring-accent"
                >
                  {collapseLabel(expanded)}
                </button>
              )}
              {message.editedAt && (
                <span title={`Editada ${formatMessageTime(message.editedAt)}`} className="select-none text-[10px] text-gray-500">
                  (editado)
                </span>
              )}
            </div>
          )
        )}
        <MessageReactions reactions={message.reactions ?? []} selfId={selfId} align={mine ? "end" : "start"} onToggle={(emoji, on) => onReact(emoji, on)} nameOf={(id) => reactorNames.find((p) => p.id === id)?.name ?? (id === message.authorId ? message.authorName : null)} onInspect={() => setNamesWanted(true)} />
        {message.thread && !inThread && (
          <button
            type="button"
            onClick={onThread}
            title="Abrir tópico"
            className="mt-1 flex max-w-full items-center gap-2 rounded-lg bg-surface-800/80 px-2.5 py-1 text-left text-xs outline-none ring-1 ring-surface-600/70 transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ThreadIcon className="h-3.5 w-3.5 shrink-0 text-accent" />
            <span className="min-w-0 truncate font-semibold text-accent">{message.thread.title}</span>
            <span className="shrink-0 text-gray-400">
              {repliesLabel(message.thread.replies)}
              {isThreadArchived(message.thread) ? " · arquivado" : ""}
            </span>
          </button>
        )}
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
          {canEdit && (
            <button
              type="button"
              onClick={startEdit}
              aria-label="Editar mensagem"
              title="Editar"
              className="rounded px-1.5 py-1 text-gray-400 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
            >
              <PencilIcon className="h-4 w-4" />
            </button>
          )}
          {canPin && (
            <button
              type="button"
              onClick={() => onPin(!pinned)}
              aria-label={pinned ? "Desafixar mensagem" : "Fixar mensagem"}
              aria-pressed={pinned}
              title={pinned ? "Desafixar" : "Fixar"}
              className={`rounded px-1.5 py-1 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent ${pinned ? "text-accent" : "text-gray-400 hover:text-ink"}`}
            >
              <PinIcon className="h-4 w-4" />
            </button>
          )}
          {canThread && (
            <button
              type="button"
              onClick={onThread}
              aria-label={message.thread ? "Abrir tópico" : "Criar tópico"}
              title={message.thread ? "Abrir tópico" : "Criar tópico"}
              className={`rounded px-1.5 py-1 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent ${message.thread ? "text-accent" : "text-gray-400 hover:text-ink"}`}
            >
              <ThreadIcon className="h-4 w-4" />
            </button>
          )}
          {onToggleSaved && (
            <button
              type="button"
              onClick={onToggleSaved}
              aria-label={saved ? "Tirar das salvas" : "Salvar mensagem"}
              aria-pressed={saved}
              title={saved ? "Tirar das salvas" : "Salvar mensagem"}
              className={`rounded px-1.5 py-1 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent ${saved ? "text-accent" : "text-gray-400 hover:text-ink"}`}
            >
              <BookmarkIcon className="h-4 w-4" />
            </button>
          )}
          {onCopyLink && (
            <button
              type="button"
              onClick={() => {
                void onCopyLink().then((ok) => {
                  if (!ok) return;
                  setLinkCopied(true);
                  window.setTimeout(() => setLinkCopied(false), 1800);
                });
              }}
              aria-label={linkCopied ? "Link copiado" : "Copiar link da mensagem"}
              title={linkCopied ? "Link copiado!" : "Copiar link da mensagem"}
              className={`rounded px-1.5 py-1 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent ${linkCopied ? "text-accent" : "text-gray-400 hover:text-ink"}`}
            >
              <CopyIcon className="h-4 w-4" />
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
      {menuAt && (
        <Suspense fallback={null}>
          <MessageContextMenu items={menuItems} x={menuAt.x} y={menuAt.y} onChoose={chooseAction} onClose={() => setMenuAt(null)} />
        </Suspense>
      )}
    </li>
  );
}

/** O chat de texto de um canal: histórico, mensagens ao vivo e a caixa para escrever. */
export default function ChatPanel({ channelId, channelName, groupName, prefix = "#", canModerate, canPin = false, groupId, group = null, selfId, onClose, closeLabel, layout, notice, restriction, headerExtra, onOpenThread, threadId, threadHeader, topSlot, overlay }: ChatPanelProps) {
  // O tópico curto do canal (definido em "Editar canal"), mostrado sob o nome. Conversa direta e tópicos não têm.
  const channelTopic = group?.channels.find((c) => c.id === channelId)?.chatTopic ?? null;
  const { store, ensureLoaded, loadMore, send, sendSticker, sendMedia, remove, react, edit, pin, openChat } = useChat();
  const limits = useMediaLimits();
  const { devices } = useSettings();
  // Num tópico, as respostas dele ficam guardadas numa chave própria; o servidor recebe o canal e o `threadId` (ChatProvider).
  const key = threadId ? threadKey(channelId, threadId) : channelId;
  const chat = useChannelChat(key);
  const connection = useChatConnection();
  const [draft, setDraft] = useDraft(selfId, key);
  const [commandDismissed, setCommandDismissed] = useState("");
  // Id da mensagem que o ↑ do campo vazio pediu para editar (a linha abre a edição e zera o pedido).
  const [editRequestId, setEditRequestId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Aviso que não é erro (mensagem retida para revisão do AutoMod).
  const [info, setInfo] = useState<string | null>(null);
  // "/lembrar ...": o lembrete recém-criado (com Desfazer) e a lista aberta por "/lembrar lista".
  const [reminderNote, setReminderNote] = useState<ReminderView | null>(null);
  const [reminderList, setReminderList] = useState<ReminderView[] | null>(null);
  const [eventList, setEventList] = useState<UpcomingEvent[] | null>(null);
  // Avisos curtos somem sozinhos: o texto de info (ex.: "Lembrete cancelado.") em alguns segundos, o
  // lembrete recém-criado (com Desfazer) um pouco depois. Cada novo aviso reinicia a contagem.
  useEffect(() => {
    if (!info) return undefined;
    const id = setTimeout(() => setInfo(null), 4000 + info.length * 40);
    return () => clearTimeout(id);
  }, [info]);
  useEffect(() => {
    if (!reminderNote) return undefined;
    const id = setTimeout(() => setReminderNote(null), 12000);
    return () => clearTimeout(id);
  }, [reminderNote]);
  // Modo lento: a hora em que esta pessoa pode enviar de novo (só para a tela; quem decide é o servidor).
  const [slowUntil, setSlowUntil] = useState(0);
  const [, setClockBump] = useState(0);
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
  // Fixadas (painel do cabeçalho), @menções e o aviso "escrevendo...".
  const [pinsOpen, setPinsOpen] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState(false);
  // Mensagens salvas (lista pessoal, só contas): o botão de cada mensagem e o painel do cabeçalho.
  const auth = useAuth();
  const canSave = auth.state.status === "authenticated" && auth.state.user.kind === "user";
  const saved = useSaved(canSave, auth.state.status === "authenticated" ? auth.state.user.id : null);
  const [savedOpen, setSavedOpen] = useState(false);
  const [mentionsOpen, setMentionsOpen] = useState(false);
  const mentionsSeenAt = useMentionsSeen();
  const sendMode = useSendMode();
  const typing = useTyping(key);
  const lastTypingPing = useRef(0);
  const [caret, setCaret] = useState(0);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionDismissed, setMentionDismissed] = useState<string | null>(null);
  const [emojiDismissed, setEmojiDismissed] = useState("");
  // O que o cargo permite neste canal (conversas diretas não têm cargos: tudo liberado). O servidor confere de novo.
  const maySend = !group || can(group, "chat.send");
  const mayAttach = !group || can(group, "chat.attach");
  const mayReact = !group || can(group, "chat.react");
  // Moderação: modo lento do canal e timeout da pessoa (quem modera mensagens não passa por modo lento).
  const slowmodeMs = group?.channels.find((c) => c.id === channelId)?.slowmodeMs ?? 0;
  const slowExempt = !group || can(group, "messages.moderate");
  const slowmodeOn = slowmodeMs > 0 && !slowExempt;
  const slowActive = slowmodeOn && slowUntil > Date.now();
  const timeoutUntil = group?.myTimeoutUntil ?? null;
  const inTimeout = timeoutUntil !== null && timeoutUntil > Date.now();
  const textOnly = restriction === "text-only";
  const noFiles = textOnly || !mayAttach;
  const blocked = restriction === "blocked" || !maySend;
  // Ao fim do timeout ou da espera do modo lento a tela se atualiza sozinha (um único temporizador, não um relógio por segundo).
  useEffect(() => {
    const ends = [timeoutUntil ?? 0, slowmodeOn ? slowUntil : 0].filter((t) => t > Date.now());
    if (ends.length === 0) return;
    const id = setTimeout(() => setClockBump((n) => n + 1), Math.max(50, Math.min(...ends) - Date.now() + 30));
    return () => clearTimeout(id);
  }, [timeoutUntil, slowmodeOn, slowUntil]);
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
    setPinsOpen(false);
    setThreadsOpen(false);
    lastTypingPing.current = 0;
  }, [key]);
  useEffect(() => () => clearTimeout(highlightTimer.current), []);

  // Este chat é o que está na tela: o que chegar nele conta como lido.
  useEffect(() => {
    ensureLoaded(key);
    // O painel de um tópico abre ao lado do chat do canal: quem está "à vista" continua sendo o canal.
    if (threadId) return;
    store.setActive(channelId);
    return () => store.setActive(null);
  }, [key, channelId, threadId, ensureLoaded, store]);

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

  // Pedido da busca (Ctrl+K): rola até a mensagem, carregando páginas mais antigas até achá-la (no máximo 12).
  const jumpId = useJumpRequest(key);
  const jumpTries = useRef(0);
  useEffect(() => {
    if (jumpId === null) {
      jumpTries.current = 0;
      return;
    }
    if (chat.status !== "ready" || chat.loadingMore) return;
    if (messages.some((m) => m.id === jumpId)) {
      store.clearJump();
      // Espera o desenho da lista antes de procurar a mensagem na tela.
      requestAnimationFrame(() => requestAnimationFrame(() => jumpTo(jumpId)));
    } else if (chat.hasMore && jumpTries.current < 12) {
      jumpTries.current += 1;
      stickToBottom.current = false;
      void loadMore(key);
    } else {
      store.clearJump();
      setJumpNote("Essa mensagem é antiga demais ou foi apagada.");
      clearTimeout(highlightTimer.current);
      highlightTimer.current = setTimeout(() => setJumpNote(null), 3500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `jumpTo` só lê refs e a lista atual; refazer a cada render repetiria o pedido
  }, [jumpId, messages, chat.status, chat.hasMore, chat.loadingMore, key]);

  /** "Criar tópico" (a mensagem ainda não tem) ou "Abrir tópico" (já tem): abre o painel do tópico. */
  async function openThreadFor(message: ChatMessage) {
    if (!onOpenThread) return;
    if (!message.thread) {
      try {
        const view = await createChatThread(channelId, message.id);
        store.updateMessage(view.parent);
        store.setThreadInfo(view);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível criar o tópico.");
        return;
      }
    }
    onOpenThread(message.id);
  }

  function startReply(message: ChatMessage) {
    setReplyTo(replyOfMessage(message));
    input.current?.focus();
  }
  // O painel de fixadas pede a lista de novo quando uma das mensagens carregadas muda de fixação.
  const pinRev = messages.filter((m) => m.pinnedAt).map((m) => m.id).join(",");
  // O mesmo para a lista de tópicos: muda quando algum tópico das mensagens carregadas ganhou resposta, título ou arquivamento.
  const threadRev = messages
    .filter((m) => m.thread)
    .map((m) => `${m.id}:${m.thread?.replies}:${m.thread?.archived ? 1 : 0}:${m.thread?.title}`)
    .join("|");

  // @menção: "@" (começo do texto ou depois de espaço) com o início de um nome logo antes do cursor.
  const mentionMatch = groupId && !textOnly ? /(^|\s)@([^\s@]{0,30})$/u.exec(draft.slice(0, caret)) : null;
  const mentionQuery = mentionMatch ? mentionMatch[2] : null;
  const members = useMentionCandidates(groupId, selfId, mentionQuery !== null);
  const people: MentionCandidate[] = group
    ? [
        ...(can(group, "chat.mention-all") ? [{ id: "tag:todos", name: "todos", kind: "all" as const }] : []),
        ...group.roles
          .filter((r) => r.mentionable || can(group, "chat.mention-all"))
          .map((r) => ({ id: `role:${r.id}`, name: r.name, kind: "role" as const, color: r.color, icon: r.icon })),
        ...members,
      ]
    : members;
  const mentionList: MentionCandidate[] =
    mentionQuery === null || mentionDismissed === `${caret}:${draft}`
      ? []
      : people
          .filter((c) => c.name.toLowerCase().includes(mentionQuery.toLowerCase()))
          .sort((a, b) => Number(b.name.toLowerCase().startsWith(mentionQuery.toLowerCase())) - Number(a.name.toLowerCase().startsWith(mentionQuery.toLowerCase())))
          .slice(0, 6);
  const mentionActive = Math.min(mentionIndex, Math.max(0, mentionList.length - 1));

  // Comandos de barra: "/" no começo do texto. Só em mensagem de texto (com anexo a caixa é legenda).
  const commandList: SlashCommand[] = staged || commandDismissed === `${caret}:${draft}` ? [] : matchCommands(commandQuery(draft, caret));
  const commandActive = Math.min(mentionIndex, Math.max(0, commandList.length - 1));

  // ":palavra" vira emoji: só quando não há menção nem comando aberto (os três usam as mesmas setas e o mesmo Enter).
  const shortcode = staged || mentionList.length > 0 || commandList.length > 0 || emojiDismissed === `${caret}:${draft}` ? null : shortcodeAt(draft, caret);
  const emojiList = shortcode ? suggestEmojis(shortcode.query) : [];
  const emojiActive = Math.min(mentionIndex, Math.max(0, emojiList.length - 1));

  function pickEmoji(emoji: string) {
    const next = applyShortcode(draft, caret, emoji);
    if (!next) return;
    setDraft(next.text);
    setMentionIndex(0);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(next.caret, next.caret);
    });
  }

  /** Ctrl+B / Ctrl+I / Ctrl+Shift+X: liga ou desliga a formatação na seleção (ou abre o par de marcadores no cursor). */
  function formatSelection(el: HTMLTextAreaElement, marker: Marker) {
    const edit = toggleMarker(el.value, el.selectionStart ?? 0, el.selectionEnd ?? 0, marker);
    if (edit.text.length > MAX_CHARS) return;
    setDraft(edit.text);
    setMentionIndex(0);
    setCaret(edit.end);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(edit.start, edit.end);
    });
  }

  function pickCommand(command: SlashCommand) {
    const inserted = `/${command.name} `;
    const rest = draft.slice(caret);
    setDraft(`${inserted}${rest}`);
    setMentionIndex(0);
    setCaret(inserted.length);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(inserted.length, inserted.length);
    });
  }

  function pickMention(candidate: MentionCandidate) {
    if (!mentionMatch) return;
    const start = caret - mentionMatch[2].length - 1; // posição do "@"
    const before = draft.slice(0, start);
    const after = draft.slice(caret);
    const inserted = `@${candidate.name} `;
    setDraft(`${before}${inserted}${after}`);
    setMentionIndex(0);
    const next = before.length + inserted.length;
    setCaret(next);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(next, next);
    });
  }

  /** Avisa os outros que estou escrevendo, no máximo uma vez a cada 3,5 s. */
  function pingTyping() {
    const now = Date.now();
    if (threadId || now - lastTypingPing.current < 3500 || connection !== "online") return;
    lastTypingPing.current = now;
    void sendTyping(channelId).catch(() => {
      // Aviso de cortesia: se falhar, ninguém precisa saber.
    });
  }

  const typingText =
    typing.length === 0
      ? null
      : typing.length === 1
        ? `${typing[0].name} está escrevendo...`
        : typing.length === 2
          ? `${typing[0].name} e ${typing[1].name} estão escrevendo...`
          : "Várias pessoas estão escrevendo...";
  // As fotos do chat, na ordem da tela: a foto ampliada usa ← e → para passar por elas.
  const photos = useMemo(() => galleryOf(messages), [messages]);
  const lastId = messages.length > 0 ? messages[messages.length - 1].id : null;
  const firstMessageId = messages.length > 0 ? messages[0].id : null;
  // "Novas mensagens": a marca de leitura é fixada quando o canal abre e a linha fica onde estava até sair (tópicos não têm).
  const [openMarker] = useState<number | null>(() => (threadId ? null : getReadMarker(selfId, channelId)));
  const dividerId = threadId ? null : unreadDividerId(messages, openMarker, selfId);
  const dividerRef = useRef<number | null>(null);
  dividerRef.current = dividerId;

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
      const divider = lastSeenId.current === null && dividerRef.current !== null ? el.querySelector<HTMLElement>("[data-unread-divider]") : null;
      if (divider) {
        // Voltando a um canal com novidade: abre na linha "Novas mensagens", não no fim.
        el.scrollTop = Math.max(0, divider.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 48);
        stickToBottom.current = false;
        setNewBelow(true);
      } else if (stickToBottom.current || mine || lastSeenId.current === null) {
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
    if (nearBottom) {
      setNewBelow(false);
      markRead();
    }
  }

  // Marca como lida a última mensagem quando a pessoa está no fim da conversa com a aba à vista.
  const markRead = () => {
    if (threadId || lastId === null || document.visibilityState !== "visible") return;
    if (stickToBottom.current) setReadMarker(selfId, channelId, lastId);
  };
  const markReadRef = useRef(markRead);
  markReadRef.current = markRead;
  useEffect(() => markReadRef.current(), [lastId, channelId, threadId]);
  useEffect(() => {
    const onVisible = () => markReadRef.current();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  function showOlder() {
    const el = scroller.current;
    if (el) heightBeforeOlder.current = el.scrollHeight;
    void loadMore(key);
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
    if (!file) return;
    if (noFiles) {
      setError(textOnly ? "Fotos e vídeos só depois de a pessoa aceitar a solicitação de mensagem." : "Você não tem permissão para anexar arquivos neste canal.");
      return;
    }
    void stageFile(file);
  }

  async function submit(media: (PreparedMedia & { name: string; previewUrl: string }) | null = staged) {
    const body = draft.trim();
    if ((!body && !media) || sending || slowActive || inTimeout) return;
    if (body.length > MAX_CHARS) {
      setError(`A mensagem passa de ${MAX_CHARS} caracteres.`);
      return;
    }
    setSending(true);
    setError(null);
    try {
      if (media) {
        setProgress(0);
        await sendMedia(key, media.blob, { caption: body, width: media.width, height: media.height, onProgress: setProgress, replyTo: replyTo?.id });
        dropStaged();
      } else {
        const command = await send(key, body, replyTo?.id);
        if (command) {
          // Comando pessoal (/lembrar): nada foi escrito no canal; mostra a resposta e limpa o campo.
          showReminderResult(command);
          setReplyTo(null);
          setDraft("");
          setCaret(0);
          lastTypingPing.current = 0;
          return;
        }
      }
      setReplyTo(null);
      setDraft("");
      setCaret(0);
      lastTypingPing.current = 0;
      stickToBottom.current = true;
      if (slowmodeOn) setSlowUntil(Date.now() + slowmodeMs);
    } catch (err) {
      if (err instanceof ApiError && err.status === HELD_STATUS) {
        // AutoMod: conta nova, a mensagem foi para a revisão dos moderadores. Não é erro: limpa o campo e avisa.
        setInfo(err.message);
        setReplyTo(null);
        setDraft("");
        setCaret(0);
      } else {
        setError(err instanceof Error ? err.message : "Não foi possível enviar a mensagem.");
      }
      setProgress(null);
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }

  /** A resposta do servidor ao "/lembrar ...": confirmação com Desfazer, a lista ou o cancelamento. */
  function showReminderResult(command: ReminderCommandResponse) {
    setReminderNote(null);
    if (command.kind === "created") {
      setReminderNote(command.reminder);
      setInfo(null);
    } else if (command.kind === "events") {
      setEventList(command.events);
      setInfo(command.events.length === 0 ? command.notice : null);
    } else if (command.kind === "list") {
      setReminderList(command.reminders);
      setInfo(command.reminders.length === 0 ? command.notice : null);
    } else {
      setInfo(command.notice);
    }
  }

  async function undoReminder(reminder: ReminderView) {
    setReminderNote(null);
    try {
      await cancelReminder(reminder.id);
      setInfo("Lembrete cancelado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível cancelar o lembrete.");
    }
  }

  async function submitSticker(id: string) {
    if (sending || slowActive || inTimeout) return;
    if (textOnly) {
      setError("Figurinhas só depois de a pessoa aceitar a solicitação de mensagem.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await sendSticker(key, id, replyTo?.id);
      setReplyTo(null);
      stickToBottom.current = true;
      setPickerOpen(false);
      if (slowmodeOn) setSlowUntil(Date.now() + slowmodeMs);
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
    threadId
      ? "min-w-0 flex-1"
      : layout === "side"
      ? "h-[45%] w-full shrink-0 md:order-1 md:h-auto md:min-w-0 md:flex-1"
      : "min-w-0 flex-1";

  return (
    <section
      data-state={closing.state}
      aria-label={threadId ? `Tópico ${channelName}` : `Chat de ${channelName}`}
      className={`${threadId ? "" : "ui-rise "}relative flex min-h-0 flex-col overflow-hidden rounded-2xl bg-surface-800 panel ${frame}`}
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
      <header className="relative flex items-center gap-2 border-b border-surface-600/60 bg-surface-700 px-3 py-2">
        {threadHeader ?? (
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold">{prefix} {channelName}</h2>
            <p className="truncate text-xs text-gray-400" title={channelTopic ?? undefined}>{channelTopic ? `${groupName} · ${channelTopic}` : groupName}</p>
          </div>
        )}
        {headerExtra}
        {onOpenThread && !threadId && (
          <>
            <button
              type="button"
              onClick={() => {
                setThreadsOpen((open) => !open);
                setPinsOpen(false);
              }}
              aria-label="Tópicos do canal"
              aria-expanded={threadsOpen}
              title="Tópicos do canal"
              className={`relative shrink-0 rounded-lg px-2 py-1.5 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent ${threadsOpen || threadRev ? "text-accent" : "text-gray-300"}`}
            >
              <ThreadIcon className="h-4 w-4" />
            </button>
            <Presence show={threadsOpen}>
              <ThreadList
                channelId={channelId}
                rev={threadRev}
                onOpen={(id) => {
                  setThreadsOpen(false);
                  onOpenThread(id);
                }}
                onClose={() => setThreadsOpen(false)}
              />
            </Presence>
          </>
        )}
        {!threadId && (
        <button
          type="button"
          onClick={() => {
            setPinsOpen((open) => !open);
            setThreadsOpen(false);
            setSavedOpen(false);
          }}
          aria-label="Mensagens fixadas"
          aria-expanded={pinsOpen}
          title="Mensagens fixadas"
          className={`relative shrink-0 rounded-lg px-2 py-1.5 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent ${pinsOpen || pinRev ? "text-accent" : "text-gray-300"}`}
        >
          <PinIcon className="h-4 w-4" />
        </button>
        )}
        {!threadId && group && (
          <button
            type="button"
            onClick={() => {
              if (!mentionsOpen) markMentionsSeen();
              setMentionsOpen((open) => !open);
              setSavedOpen(false);
              setPinsOpen(false);
              setThreadsOpen(false);
            }}
            aria-label="Menções"
            aria-expanded={mentionsOpen}
            title="Menções: mensagens que citam você"
            className={`relative shrink-0 rounded-lg px-2 py-1.5 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent ${mentionsOpen ? "text-accent" : "text-gray-300"}`}
          >
            <AtSignIcon className="h-4 w-4" />
            {!mentionsOpen && hasNewMention(messages, selfId, mentionsSeenAt) && <span aria-label="Menções novas" className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-accent" />}
          </button>
        )}
        <Presence show={mentionsOpen && !threadId && !!group}>
          <Suspense fallback={null}>
            <MentionsInbox
              onClose={() => setMentionsOpen(false)}
              onOpen={(hit) => {
                setMentionsOpen(false);
                const target = mentionTarget(hit);
                if (target.channelId !== channelId) openChat(target.channelId);
                store.requestJump(target.channelId, target.jumpTo);
              }}
            />
          </Suspense>
        </Presence>
        {!threadId && canSave && (
          <button
            type="button"
            onClick={() => {
              setSavedOpen((open) => !open);
              setPinsOpen(false);
              setThreadsOpen(false);
            }}
            aria-label="Mensagens salvas"
            aria-expanded={savedOpen}
            title="Mensagens salvas"
            className={`relative shrink-0 rounded-lg px-2 py-1.5 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent ${savedOpen ? "text-accent" : "text-gray-300"}`}
          >
            <BookmarkIcon className="h-4 w-4" />
          </button>
        )}
        <Presence show={savedOpen && !threadId && canSave}>
          <Suspense fallback={null}>
            <SavedMessages
              onClose={() => setSavedOpen(false)}
              onOpen={(item) => {
                setSavedOpen(false);
                // Abre o canal da mensagem (ou a origem do tópico, se for resposta de tópico) e rola até ela.
                if (item.channelId !== channelId) openChat(item.channelId);
                store.requestJump(item.channelId, item.message.threadId ?? item.message.id);
              }}
            />
          </Suspense>
        </Presence>
        <Presence show={pinsOpen && !threadId}>
          <PinnedPanel
            channelId={channelId}
            rev={pinRev}
            canPin={canPin}
            onJump={(id) => {
              setPinsOpen(false);
              jumpTo(id);
            }}
            onUnpin={(id) => void pin(channelId, id, false).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível desafixar."))}
            onClose={() => setPinsOpen(false)}
          />
        </Presence>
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
          {topSlot}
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
              <button type="button" onClick={() => ensureLoaded(key)} className="rounded-lg bg-surface-600 px-3 py-1.5 text-gray-100 hover:bg-surface-600/70">
                Tentar de novo
              </button>
            </div>
          ) : messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-400">{threadId ? (restriction === "blocked" ? "Este tópico não teve respostas." : "Ainda não tem resposta neste tópico. Escreva a primeira!") : "Ainda não tem conversa aqui. Mande a primeira mensagem!"}</p>
          ) : (
            <GalleryContext.Provider value={photos}>
            <ol role="log" aria-live="polite" aria-label={`Mensagens de ${channelName}`}>
              {messages.map((message, i) => (
                <Fragment key={message.id}>
                {startsNewDay(messages[i - 1], message) && (
                  <li role="separator" aria-label={dayLabel(message.createdAt)} data-day-divider className="mt-3 flex items-center gap-2 px-2 text-[11px] font-semibold text-gray-400">
                    <span className="h-px flex-1 bg-surface-600" />
                    {dayLabel(message.createdAt)}
                    <span className="h-px flex-1 bg-surface-600" />
                  </li>
                )}
                {message.id === dividerId && (
                  <li data-unread-divider role="separator" aria-label="Novas mensagens" className="mt-3 flex items-center gap-2 px-2 text-[11px] font-semibold uppercase text-accent">
                    <span className="h-px flex-1 bg-accent/50" />
                    Novas mensagens
                    <span className="h-px flex-1 bg-accent/50" />
                  </li>
                )}
                <Row
                  message={message}
                  grouped={message.id !== dividerId && continuesGroup(messages[i - 1], message)}
                  mine={message.authorId === selfId}
                  selfId={selfId}
                  group={group}
                  canReact={restriction !== "blocked" && mayReact}
                  canPin={canPin && !threadId && restriction !== "blocked"}
                  inThread={!!threadId}
                  canThread={!!onOpenThread && !threadId && (!!message.thread || (maySend && restriction !== "blocked"))}
                  onThread={() => void openThreadFor(message)}
                  saved={saved.keys.has(savedKey(channelId, message.id))}
                  onRemind={threadId || restriction === "blocked" ? undefined : (choice) => {
                    void createReminder(channelId, remindText(message), remindDelay(choice))
                      .then(() => setInfo(remindConfirmation(choice)))
                      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível criar o lembrete."));
                  }}
                  onToggleSaved={canSave && restriction !== "blocked" ? () => void toggleSaved(channelId, message.id, !saved.keys.has(savedKey(channelId, message.id))).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível salvar.")) : undefined}
                  onCopyLink={threadId ? undefined : () => copyText(buildMessageLink(`${window.location.origin}${window.location.pathname}`, channelId, message.id))}
                  onEdit={(body) => edit(key, message.id, body)}
                  editRequested={editRequestId === message.id}
                  onEditRequestHandled={() => setEditRequestId(null)}
                  onEditClosed={() => input.current?.focus()}
                  onPin={(on) => void pin(channelId, message.id, on).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível fixar."))}
                  highlighted={highlightId === message.id}
                  onReply={() => startReply(message)}
                  onJump={jumpTo}
                  onReact={(emoji, on) => void react(key, message.id, emoji, on).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível reagir."))}
                  canDelete={message.authorId === selfId || (canModerate?.(message.authorId) ?? false)}
                  onDelete={() => void remove(key, message.id).catch((err: unknown) => setError(err instanceof Error ? err.message : "Não foi possível apagar."))}
                />
                </Fragment>
              ))}
            </ol>
            </GalleryContext.Provider>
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

      {blocked && (notice || !maySend) && (
        <div className="border-t border-surface-600/60 p-2">
          {notice ?? <p className="rounded-lg bg-surface-800 px-3 py-2 text-center text-sm text-gray-300">Você não tem permissão para enviar mensagens neste canal.</p>}
        </div>
      )}
      {!blocked && inTimeout && timeoutUntil !== null && <TimeoutNotice until={timeoutUntil} />}
      {!blocked && !inTimeout && (
      <form
        className="relative border-t border-surface-600/60 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {typingText && (
          <p role="status" className="pointer-events-none absolute -top-5 left-3 z-10 rounded-full bg-surface-800 px-2 text-xs text-gray-300">
            {typingText}
          </p>
        )}
        {mentionList.length > 0 && (
          <div className="absolute bottom-full left-2 z-20 mb-1">
            <MentionPicker candidates={mentionList} active={mentionActive} onPick={pickMention} onHover={setMentionIndex} />
          </div>
        )}
        {mentionList.length === 0 && commandList.length > 0 && (
          <div className="absolute bottom-full left-2 z-20 mb-1">
            <CommandPicker commands={commandList} active={commandActive} onPick={pickCommand} onHover={setMentionIndex} />
          </div>
        )}
        {emojiList.length > 0 && shortcode && (
          <div className="absolute bottom-full left-2 z-20 mb-1">
            <EmojiSuggest emojis={emojiList} query={shortcode.query} active={emojiActive} onPick={pickEmoji} onHover={setMentionIndex} />
          </div>
        )}
        {notice && <div className="mb-2">{notice}</div>}
        {error && (
          <p role="alert" className="mb-1.5 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
            {error}
          </p>
        )}
        {info && (
          <p role="status" className="mb-1.5 rounded bg-accent/10 px-2 py-1 text-xs text-accent">
            {info}
          </p>
        )}
        {reminderNote && (
          <p role="status" className="mb-1.5 flex items-center gap-2 rounded bg-accent/10 px-2 py-1 text-xs text-accent">
            <span className="min-w-0 flex-1 break-words">{createdNotice(reminderNote)}</span>
            <button
              type="button"
              onClick={() => void undoReminder(reminderNote)}
              className="shrink-0 rounded px-1.5 py-0.5 font-semibold underline outline-none transition hover:bg-accent/20 focus-visible:ring-2 focus-visible:ring-accent"
            >
              Desfazer
            </button>
            <button
              type="button"
              onClick={() => setReminderNote(null)}
              aria-label="Fechar aviso"
              className="shrink-0 rounded px-1.5 py-0.5 outline-none transition hover:bg-accent/20 focus-visible:ring-2 focus-visible:ring-accent"
            >
              ×
            </button>
          </p>
        )}
        {slowmodeOn && <SlowmodeNotice intervalMs={slowmodeMs} until={slowUntil} />}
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
          {!noFiles && (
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
          {!noFiles && canUseCamera && (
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
            aria-label={threadId ? `Responder no tópico ${channelName}` : `Mensagem para ${prefix} ${channelName}`}
            placeholder={staged ? "Legenda (opcional)" : threadId ? "Responder no tópico" : `Mensagem para ${prefix} ${channelName}`}
            onPaste={(e) => {
              // Colar uma imagem (print, foto copiada) anexa o arquivo.
              const file = Array.from(e.clipboardData.files as ArrayLike<File>).find((f) => classifyFile(f) !== null);
              if (file) {
                e.preventDefault();
                pickFiles([file]);
              }
            }}
            role={groupId ? "combobox" : undefined}
            aria-expanded={groupId ? mentionList.length > 0 || commandList.length > 0 || emojiList.length > 0 : undefined}
            aria-controls={mentionList.length > 0 ? "mention-list" : commandList.length > 0 ? "command-list" : emojiList.length > 0 ? "emoji-list" : undefined}
            aria-autocomplete={groupId ? "list" : undefined}
            onChange={(e) => {
              setDraft(e.target.value);
              setCaret(e.target.selectionStart ?? e.target.value.length);
              setMentionIndex(0);
              if (error) setError(null);
              if (info) setInfo(null);
              if (e.target.value.trim().length > 0) pingTyping();
            }}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
            onKeyDown={(e) => {
              const marker = markerForKey(e.nativeEvent);
              if (marker) {
                e.preventDefault();
                formatSelection(e.currentTarget, marker);
                return;
              }
              if (emojiList.length > 0 && !e.nativeEvent.isComposing) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex((emojiActive + (e.key === "ArrowDown" ? 1 : emojiList.length - 1)) % emojiList.length);
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  pickEmoji(emojiList[emojiActive]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setEmojiDismissed(`${caret}:${draft}`);
                  return;
                }
              }
              if (mentionList.length === 0 && commandList.length > 0 && !e.nativeEvent.isComposing) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex((commandActive + (e.key === "ArrowDown" ? 1 : commandList.length - 1)) % commandList.length);
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  pickCommand(commandList[commandActive]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setCommandDismissed(`${caret}:${draft}`);
                  return;
                }
              }
              if (mentionList.length > 0 && !e.nativeEvent.isComposing) {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setMentionIndex((mentionActive + (e.key === "ArrowDown" ? 1 : mentionList.length - 1)) % mentionList.length);
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  pickMention(mentionList[mentionActive]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionDismissed(`${caret}:${draft}`);
                  return;
                }
              }
              // ↑ com o campo vazio: edita a sua última mensagem.
              if (opensLastEdit(e.nativeEvent, draft, mentionList.length > 0 || commandList.length > 0 || emojiList.length > 0)) {
                const id = lastEditableId(messages, selfId);
                if (id !== null) {
                  e.preventDefault();
                  setEditRequestId(id);
                }
                return;
              }
              // Enter envia (ou Ctrl/Cmd+Enter, na outra opção); Shift+Enter quebra a linha. Durante a composição (acentos, japonês...) Enter só confirma o texto.
              if (sendsMessage(e.nativeEvent, sendMode)) {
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
            disabled={sending || slowActive || (draft.trim().length === 0 && !staged) || remaining < 0}
            aria-label="Enviar mensagem"
            title={sendHint(sendMode, /Mac|iPhone|iPad/.test(navigator.platform))}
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
      {overlay}
      {eventList && (
        <Suspense fallback={null}>
          <EventsDialog events={eventList} selfId={selfId} onClose={() => setEventList(null)} />
        </Suspense>
      )}
      {reminderList && (
        <Suspense fallback={null}>
          <RemindersDialog reminders={reminderList} onClose={() => setReminderList(null)} />
        </Suspense>
      )}
      {cameraOpen && <CameraCaptureDialog deviceId={devices.videoinput} onClose={() => setCameraOpen(false)} onPhoto={(file, sendNow) => void takePhoto(file, sendNow)} />}
    </section>
  );
}
