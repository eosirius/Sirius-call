import { useEffect, useRef, useState } from "react";
import { useChannelChat } from "../../hooks/useChat";
import { useFriends } from "../../hooks/useFriends";
import CallButton from "../call/CallButton";
import ChatPanel from "./ChatPanel";

/** Espelha o limite do servidor (server/src/friends/dm.ts). */
const REQUEST_LIMIT = 3;

/**
 * Com quem é a conversa e em que pé ela está:
 *  - "friend": amigos (conversa completa);
 *  - "received": a pessoa mandou uma solicitação de mensagem e ainda não respondi (aceitar, recusar ou bloquear);
 *  - "sent": mandei uma solicitação e espero (só texto, até 3 mensagens);
 *  - "new": ainda não escrevi nada (a primeira mensagem vira a solicitação);
 *  - "accepted": a solicitação foi aceita (conversa completa, sem ser amigos).
 */
export type DirectRelation = "friend" | "received" | "sent" | "new" | "accepted";

export interface DirectPeer {
  id: string;
  name: string;
  channelId: string;
  relation: DirectRelation;
}

interface DirectChatProps {
  peer: DirectPeer;
  selfId: string;
  onClose: () => void;
  closeLabel: string;
  layout: "side" | "full";
}

const primary =
  "rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-surface-900 outline-none transition hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink disabled:cursor-wait disabled:opacity-60";
const secondary =
  "rounded-lg bg-surface-600 px-3 py-1 text-xs font-medium text-gray-100 outline-none transition hover:bg-surface-600/70 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-wait disabled:opacity-60";

/** A conversa direta: o mesmo chat dos canais, mais o "li" (zera as não lidas) e os avisos de solicitação de mensagem. */
export default function DirectChat({ peer, selfId, onClose, closeLabel, layout }: DirectChatProps) {
  const friends = useFriends();
  const { markRead } = friends;
  const chat = useChannelChat(peer.channelId);
  const lastId = chat.messages.length > 0 ? chat.messages[chat.messages.length - 1].id : null;
  const lastMarked = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Abriu a conversa, chegou mensagem com a aba à vista, ou voltou para a aba: marca como lida (no máximo a cada 2 s).
  useEffect(() => {
    function mark() {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastMarked.current < 2000) return;
      lastMarked.current = now;
      void markRead(peer.id);
    }
    mark();
    const trailing = window.setTimeout(mark, 2100); // pega a mensagem que chegou logo depois do primeiro aviso
    document.addEventListener("visibilitychange", mark);
    window.addEventListener("focus", mark);
    return () => {
      window.clearTimeout(trailing);
      document.removeEventListener("visibilitychange", mark);
      window.removeEventListener("focus", mark);
    };
  }, [peer.id, lastId, markRead]);

  async function run(action: () => Promise<unknown>, fallback: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const friendButton = (
    <button
      type="button"
      disabled={busy}
      className={secondary}
      onClick={() =>
        void run(async () => {
          const state = await friends.request({ userId: peer.id });
          if (state === "pending") setError(null);
        }, "Não foi possível pedir amizade.")
      }
    >
      Pedir amizade
    </button>
  );

  const mine = chat.messages.filter((m) => m.authorId === selfId).length;
  let notice = null;
  let restriction: "text-only" | "blocked" | undefined;

  if (peer.relation === "received") {
    notice = (
      <div role="region" aria-label="Solicitação de mensagem" className="rounded-xl border border-accent/30 bg-accent/10 p-3 text-sm text-gray-100">
        <p>
          <strong>{peer.name}</strong> não é seu amigo e quer conversar com você. Se aceitar, vocês trocam mensagens normalmente (responder também aceita). Se recusar, a conversa some e a pessoa não consegue mais escrever.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button type="button" disabled={busy} className={primary} onClick={() => void run(() => friends.answerMessageRequest(peer.id, true), "Não foi possível aceitar.")}>
            Aceitar
          </button>
          <button type="button" disabled={busy} className={secondary} onClick={() => void run(() => friends.answerMessageRequest(peer.id, false), "Não foi possível recusar.")}>
            Recusar
          </button>
          <button type="button" disabled={busy} className={secondary} onClick={() => void run(() => friends.block(peer.id), "Não foi possível bloquear.")}>
            Bloquear
          </button>
        </div>
      </div>
    );
  } else if (peer.relation === "sent" || peer.relation === "new") {
    const full = mine >= REQUEST_LIMIT;
    restriction = full ? "blocked" : "text-only";
    notice = (
      <div role="status" className="rounded-xl border border-surface-600 bg-surface-700 p-3 text-sm text-gray-200">
        <p>
          {full
            ? `Você já mandou ${REQUEST_LIMIT} mensagens. Espere ${peer.name} aceitar a solicitação ou peça amizade.`
            : peer.relation === "new"
              ? `${peer.name} não é seu amigo. Sua mensagem vai como solicitação de mensagem: só texto, até ${REQUEST_LIMIT} mensagens, até a pessoa aceitar.`
              : `Solicitação enviada. Até ${peer.name} aceitar, só dá para mandar texto (${mine} de ${REQUEST_LIMIT} mensagens).`}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">{friendButton}</div>
      </div>
    );
  } else if (peer.relation === "accepted") {
    notice = (
      <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl bg-surface-700 px-3 py-2 text-xs text-gray-300">
        <span className="min-w-0 flex-1">Vocês ainda não são amigos.</span>
        {friendButton}
      </div>
    );
  }

  return (
    <ChatPanel
      channelId={peer.channelId}
      channelName={peer.name}
      groupName={peer.relation === "friend" ? "Mensagem direta" : "Mensagem direta · não são amigos"}
      prefix="@"
      canPin={peer.relation === "friend"}
      selfId={selfId}
      onClose={onClose}
      closeLabel={closeLabel}
      layout={layout}
      notice={
        notice ? (
          <>
            {notice}
            {error && (
              <p role="alert" className="mt-1.5 rounded bg-red-500/10 px-2 py-1 text-xs text-red-400">
                {error}
              </p>
            )}
          </>
        ) : undefined
      }
      restriction={restriction}
      headerExtra={
        peer.relation === "friend" ? (
          <CallButton
            friendId={peer.id}
            friendName={peer.name}
            onError={setError}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-gray-300 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          />
        ) : undefined
      }
    />
  );
}
