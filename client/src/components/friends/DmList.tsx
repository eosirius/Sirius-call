import { buildDmList, type DmItem } from "../../lib/friends/home";
import type { FriendsOverview } from "../../lib/api";
import Avatar from "../Avatar";
import Badge from "../Badge";
import StatusDot from "./StatusDot";

function preview(item: DmItem): string {
  if (item.pending) return "Solicitação enviada";
  if (item.lastBody === null) return "Sem mensagens";
  return `${item.lastAuthorId === item.id ? "" : "Você: "}${item.lastBody}`;
}

interface DmListProps {
  overview: FriendsOverview | null;
  /** A conversa aberta agora (fica destacada). */
  openChannelId: string | null;
  onOpen: (channelId: string) => void;
  /** Mostra a última mensagem sob o nome (a lista lateral só mostra o nome; a do celular mostra os dois). */
  detailed?: boolean;
}

/** A lista de mensagens diretas: avatar com bolinha de status, nome, selo e o número de mensagens não lidas. */
export default function DmList({ overview, openChannelId, onOpen, detailed = false }: DmListProps) {
  const items = buildDmList(overview);
  if (!overview) return <p className="px-2 py-2 text-xs text-gray-400">Carregando conversas...</p>;
  if (items.length === 0) {
    return <p className="px-2 py-2 text-xs text-gray-400">Nenhuma conversa ainda. Toque no balão de um amigo na página de Amigos para começar.</p>;
  }
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const open = openChannelId === item.channelId;
        return (
          <li key={item.channelId}>
            <button
              type="button"
              onClick={() => onOpen(item.channelId)}
              aria-pressed={open}
              aria-label={`Conversar com ${item.name}${item.unread > 0 ? `, ${item.unread} ${item.unread === 1 ? "não lida" : "não lidas"}` : ""}`}
              className={`flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-accent ${
                open ? "bg-surface-600 text-ink" : item.unread > 0 ? "text-ink hover:bg-surface-700/70" : "text-gray-300 hover:bg-surface-700/70 hover:text-ink"
              }`}
            >
              <span className="relative shrink-0">
                <Avatar avatar={item.avatar} name={item.name} frame={item.frame} className="h-8 w-8 text-xs" />
                {item.status && <StatusDot status={item.status} className="!border-surface-800" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm">
                  <span className={`truncate ${item.unread > 0 ? "font-semibold" : "font-medium"}`}>{item.name}</span>
                  <Badge badge={item.badge} compact />
                </span>
                {detailed && <span className="block truncate text-xs text-gray-400">{preview(item)}</span>}
              </span>
              {item.unread > 0 && (
                <span aria-hidden="true" className="flex h-4 min-w-[1rem] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
                  {item.unread > 99 ? "99+" : item.unread}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
