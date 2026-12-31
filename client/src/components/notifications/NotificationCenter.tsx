import { useEffect } from "react";
import { useNotificationItems } from "../../hooks/useNotificationCenter";
import { formatMessageTime } from "../../lib/chat/format";
import {
  clearNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  removeNotification,
  type NotificationItem,
  type NotificationKind,
} from "../../lib/notifications/center";
import { BellIcon } from "../icons";
import Modal from "../Modal";

interface NotificationCenterProps {
  onClose: () => void;
  /** Abre o canal ou a conversa direta da notificação (e a constelação dela, quando tem). */
  onOpenChannel: (channelId: string, groupId?: string) => void;
  onOpenCollection: () => void;
  onOpenFriends: () => void;
}

const KIND_LABEL: Record<NotificationKind, string> = {
  mention: "Menção",
  dm: "Mensagem direta",
  message: "Mensagem",
  friend: "Amizade",
  request: "Solicitação",
  achievement: "Conquista",
  reminder: "Lembrete",
};

/**
 * Central de notificações: o histórico (neste navegador) do que avisou a pessoa. Abrir a janela marca tudo como lido;
 * clicar num item leva ao canal, à conversa, à Coleção ou à tela de Amigos. É silenciosa: nada aqui toca som nem acende o sistema.
 */
export default function NotificationCenter({ onClose, onOpenChannel, onOpenCollection, onOpenFriends }: NotificationCenterProps) {
  const items = useNotificationItems();

  // Abriu a janela = viu tudo. Os itens guardam `read` só para o selo; a lista mostra o que era novo até esta abertura.
  useEffect(() => {
    markAllNotificationsRead();
  }, [items.length]);

  function open(item: NotificationItem) {
    markNotificationRead(item.id);
    onClose();
    if (item.kind === "achievement") onOpenCollection();
    else if (item.kind === "friend" || item.kind === "request") onOpenFriends();
    else if (item.channelId) onOpenChannel(item.channelId, item.groupId);
  }

  return (
    <Modal title="Notificações" size="md" onClose={onClose}>
      <div className="p-4">
        {items.length === 0 ? (
          <div className="space-y-2 py-8 text-center text-sm text-gray-300">
            <BellIcon className="mx-auto h-8 w-8 text-gray-500" />
            <p>Nada por aqui ainda.</p>
            <p className="text-xs text-gray-400">Menções, mensagens diretas, pedidos de amizade e conquistas aparecem neste histórico.</p>
          </div>
        ) : (
          <>
            <div className="mb-2 flex items-center justify-between text-xs text-gray-400">
              <span>{items.length === 1 ? "1 notificação" : `${items.length} notificações`}</span>
              <button
                type="button"
                onClick={clearNotifications}
                className="rounded px-2 py-1 outline-none transition hover:bg-surface-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
              >
                Limpar tudo
              </button>
            </div>
            <ul className="space-y-1" aria-label="Histórico de notificações">
              {items.map((item) => (
                <li key={item.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => open(item)}
                    className="flex w-full flex-col gap-0.5 rounded-xl bg-surface-800 px-3 py-2 pr-9 text-left outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="flex items-baseline gap-2 text-xs text-gray-400">
                      <span className="font-semibold text-accent">{KIND_LABEL[item.kind]}</span>
                      <time dateTime={new Date(item.at).toISOString()}>{formatMessageTime(item.at)}</time>
                    </span>
                    <span className="truncate text-sm font-semibold text-ink">{item.title}</span>
                    {item.body && <span className="line-clamp-2 break-words text-sm text-gray-300">{item.body}</span>}
                  </button>
                  <button
                    type="button"
                    aria-label={`Remover notificação: ${item.title}`}
                    onClick={() => removeNotification(item.id)}
                    className="absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-gray-400 opacity-0 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent group-hover:opacity-100"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
