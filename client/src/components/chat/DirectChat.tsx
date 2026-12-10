import { useEffect, useRef } from "react";
import { useChannelChat } from "../../hooks/useChat";
import { useFriends } from "../../hooks/useFriends";
import type { Friend } from "../../lib/api";
import ChatPanel from "./ChatPanel";

interface DirectChatProps {
  friend: Friend;
  selfId: string;
  onClose: () => void;
  closeLabel: string;
  layout: "side" | "full";
}

/** A conversa direta com um amigo: o mesmo chat dos canais, mais o "li": enquanto está na tela, as não lidas são zeradas. */
export default function DirectChat({ friend, selfId, onClose, closeLabel, layout }: DirectChatProps) {
  const { markRead } = useFriends();
  const chat = useChannelChat(friend.dm.channelId);
  const lastId = chat.messages.length > 0 ? chat.messages[chat.messages.length - 1].id : null;
  const lastMarked = useRef(0);

  // Abriu a conversa, chegou mensagem com a aba à vista, ou voltou para a aba: marca como lida (no máximo a cada 2 s).
  useEffect(() => {
    function mark() {
      if (document.hidden) return;
      const now = Date.now();
      if (now - lastMarked.current < 2000) return;
      lastMarked.current = now;
      void markRead(friend.id);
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
  }, [friend.id, lastId, markRead]);

  return (
    <ChatPanel
      channelId={friend.dm.channelId}
      channelName={friend.name}
      groupName="Mensagem direta"
      prefix="@"
      isOwner={false}
      selfId={selfId}
      onClose={onClose}
      closeLabel={closeLabel}
      layout={layout}
    />
  );
}
