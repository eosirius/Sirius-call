import { useEffect, useState } from "react";
import { useChat, useThreadGone, useThreadInfo } from "../../hooks/useChat";
import { useClosing } from "../../hooks/useClosing";
import { updateChatThread, type Group } from "../../lib/api";
import { formatMessageTime } from "../../lib/chat/format";
import { isThreadArchived, repliesLabel, threadKey } from "../../lib/chat/threads";
import Avatar from "../Avatar";
import { LockIcon, PencilIcon, ThreadIcon } from "../icons";
import ChatPanel from "./ChatPanel";

interface ThreadPanelProps {
  channelId: string;
  channelName: string;
  /** A mensagem de origem (o id do tópico). */
  threadId: number;
  groupName: string;
  group: Group;
  selfId: string;
  /** Quem modera o canal (arquiva, reabre e renomeia qualquer tópico). O servidor confere. */
  canPin: boolean;
  canModerate: (authorId: string) => boolean;
  onClose: () => void;
  /** Volta ao canal e destaca a mensagem de origem. */
  onShowOrigin: () => void;
}

/**
 * O painel de um tópico (thread): desliza da direita por cima do chat do canal (tela cheia no celular). As respostas
 * usam o mesmo ChatPanel do canal; aqui entram o cabeçalho do tópico, a mensagem de origem e o aviso de arquivado.
 * Carrega sob demanda (lazy) porque a maioria das sessões nunca abre um tópico.
 */
export default function ThreadPanel({ channelId, channelName, threadId, groupName, group, selfId, canPin, canModerate, onClose, onShowOrigin }: ThreadPanelProps) {
  const { store } = useChat();
  const key = threadKey(channelId, threadId);
  const info = useThreadInfo(key);
  const gone = useThreadGone(key);
  const closing = useClosing(onClose);
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Quando o prazo de 24 h passa com o painel aberto, a tela vira "arquivado" no mesmo instante.
  const [now, setNow] = useState(() => Date.now());
  const archiveAt = info?.archiveAt ?? null;
  useEffect(() => {
    if (archiveAt === null) return;
    const wait = archiveAt - Date.now();
    if (wait <= 0) return;
    // setTimeout não passa de ~24 dias; o prazo é de 1 dia.
    const timer = setTimeout(() => setNow(Date.now()), wait + 50);
    return () => clearTimeout(timer);
  }, [archiveAt]);

  const archived = info ? isThreadArchived(info, now) : false;
  const mayManage = !!info && (info.createdBy === selfId || canPin);

  async function change(changes: { archived?: boolean; title?: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const view = await updateChatThread(channelId, threadId, changes);
      store.setThreadInfo(view);
      store.updateMessage(view.parent);
      setNow(Date.now());
      setRenaming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível mudar o tópico.");
    } finally {
      setBusy(false);
    }
  }

  const shell = "ui-slide-right absolute inset-y-0 right-0 z-30 flex w-full max-w-full md:w-[26rem]";
  const iconButton = "shrink-0 rounded-lg px-2 py-1.5 text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50";

  if (gone) {
    return (
      <div data-state={closing.state} className={shell}>
        <section aria-label="Tópico apagado" className="panel flex min-h-0 flex-1 flex-col items-center justify-center gap-3 rounded-2xl bg-surface-800 p-6 text-center">
          <ThreadIcon className="h-8 w-8 text-gray-400" />
          <p className="text-sm text-gray-200">Este tópico foi apagado.</p>
          <button type="button" onClick={closing.close} className="rounded-lg bg-surface-600 px-3 py-1.5 text-sm text-gray-100 outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent">
            Fechar
          </button>
        </section>
      </div>
    );
  }

  const header = (
    <>
      <div className="min-w-0 flex-1">
        {renaming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (draftTitle.trim()) void change({ title: draftTitle });
            }}
          >
            <input
              autoFocus
              value={draftTitle}
              maxLength={60}
              aria-label="Nome do tópico"
              onChange={(e) => setDraftTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setRenaming(false);
                }
              }}
              className="w-full rounded-lg bg-surface-800 px-2 py-1 text-sm text-ink outline-none ring-1 ring-accent/60 focus-visible:ring-2 focus-visible:ring-accent"
            />
          </form>
        ) : (
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <ThreadIcon className="h-4 w-4 shrink-0 text-accent" />
            <span className="truncate">{info?.title ?? "Tópico"}</span>
            {archived && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-600 px-1.5 py-0.5 text-[10px] font-medium text-gray-300">
                <LockIcon className="h-3 w-3" /> Arquivado
              </span>
            )}
          </h2>
        )}
        <p className="truncate text-xs text-gray-400">
          # {channelName}
          {info ? ` · ${repliesLabel(info.replies)}` : ""}
        </p>
      </div>
      {mayManage && !renaming && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setDraftTitle(info?.title ?? "");
            setRenaming(true);
          }}
          aria-label="Renomear tópico"
          title="Renomear tópico"
          className={iconButton}
        >
          <PencilIcon className="h-4 w-4" />
        </button>
      )}
      {mayManage && !archived && (
        <button type="button" disabled={busy} onClick={() => void change({ archived: true })} className={`${iconButton} text-xs font-medium`} title="Arquivar: o tópico fica só para leitura">
          Arquivar
        </button>
      )}
      <button type="button" onClick={closing.close} aria-label="Fechar tópico" title="Fechar tópico" className={`${iconButton} text-lg leading-none`}>
        ×
      </button>
    </>
  );

  const origin = info ? (
    <div className="mb-2 rounded-xl bg-surface-700 p-2.5">
      <div className="flex items-center gap-2">
        <Avatar avatar={info.parent.avatar} name={info.parent.authorName} frame={info.parent.frame} className="h-7 w-7 text-xs" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{info.parent.authorName}</span>
        <time dateTime={new Date(info.parent.createdAt).toISOString()} className="shrink-0 text-xs text-gray-400">
          {formatMessageTime(info.parent.createdAt)}
        </time>
      </div>
      {info.parent.body ? (
        <p className="mt-1.5 line-clamp-6 whitespace-pre-wrap break-words text-sm text-gray-200">{info.parent.body}</p>
      ) : (
        <p className="mt-1.5 text-sm italic text-gray-400">{info.parent.sticker ? "Figurinha" : info.parent.attachment?.kind === "video" ? "Vídeo" : "Foto"}</p>
      )}
      <button type="button" onClick={onShowOrigin} className="mt-1.5 rounded text-xs font-medium text-accent outline-none transition hover:underline focus-visible:ring-2 focus-visible:ring-accent">
        Ver no canal
      </button>
    </div>
  ) : null;

  const failure = error ? (
    <p role="alert" className="rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
      {error}
    </p>
  ) : null;
  const notice = archived ? (
    <div className="space-y-1.5">
      <p role="status" className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-800 px-3 py-2 text-sm text-gray-300">
        <LockIcon className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">Este tópico está arquivado: só dá para ler.</span>
        {mayManage && (
          <button type="button" disabled={busy} onClick={() => void change({ archived: false })} className="rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:opacity-50">
            Reabrir
          </button>
        )}
      </p>
      {failure}
    </div>
  ) : (
    (failure ?? undefined)
  );

  return (
    <div
      data-state={closing.state}
      className={shell}
      onKeyDown={(e) => {
        // Esc fecha o painel, menos quando está sendo usado para cancelar outra coisa (campo de texto).
        if (e.key === "Escape" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) closing.close();
      }}
    >
      <ChatPanel
        channelId={channelId}
        channelName={info?.title ?? "tópico"}
        groupName={groupName}
        groupId={group.id}
        group={group}
        selfId={selfId}
        canModerate={canModerate}
        layout="full"
        threadId={threadId}
        threadHeader={header}
        topSlot={origin}
        restriction={archived ? "blocked" : undefined}
        notice={notice}
      />
    </div>
  );
}
