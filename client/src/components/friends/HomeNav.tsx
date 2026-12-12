import type { ReactNode } from "react";
import { useFriends } from "../../hooks/useFriends";
import type { HomeView } from "../../lib/friends/home";
import { ChatIcon, PlusIcon, SearchIcon, UsersIcon } from "../icons";
import DmList from "./DmList";

interface HomeNavProps {
  view: HomeView;
  /** A conversa direta aberta agora (null = a página de Amigos ou de solicitações). */
  openChannelId: string | null;
  onView: (view: HomeView) => void;
  onOpenDirect: (channelId: string) => void;
  /** "Encontre ou comece uma conversa": abre a busca do app (Ctrl K), que também acha amigos. */
  onSearch: () => void;
}

const row =
  "flex w-full min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm outline-none transition focus-visible:ring-2 focus-visible:ring-accent";

function NavItem({ active, label, badge, onClick, children }: { active: boolean; label: string; badge: number; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={badge > 0 ? `${label} (${badge})` : label}
      className={`${row} ${active ? "bg-surface-600 font-semibold text-ink" : "text-gray-300 hover:bg-surface-700/70 hover:text-ink"}`}
    >
      <span className="shrink-0 opacity-90">{children}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge > 0 && (
        <span aria-hidden="true" className="flex h-4 min-w-[1rem] shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

/**
 * A coluna do meio da barra lateral quando a tela de Amigos está aberta (no lugar dos canais da constelação), como a página
 * inicial do Discord: busca de conversa, Amigos, Solicitações de mensagens e a lista de Mensagens diretas.
 */
export default function HomeNav({ view, openChannelId, onView, onOpenDirect, onSearch }: HomeNavProps) {
  const { overview } = useFriends();
  const pendingFriends = overview?.incoming.length ?? 0;
  const requests = overview?.messageRequests.length ?? 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-surface-600/50 p-3">
        <button
          type="button"
          onClick={onSearch}
          className="flex w-full items-center gap-2 rounded-lg bg-surface-900/70 px-3 py-2 text-left text-sm text-gray-400 outline-none transition hover:bg-surface-900 focus-visible:ring-2 focus-visible:ring-accent"
        >
          <SearchIcon className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">Encontre ou comece uma conversa</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 pt-2">
        <nav aria-label="Amigos e mensagens" className="space-y-0.5">
          <NavItem active={view === "friends" && openChannelId === null} label="Amigos" badge={pendingFriends} onClick={() => onView("friends")}>
            <UsersIcon className="h-5 w-5" />
          </NavItem>
          <NavItem active={view === "requests" && openChannelId === null} label="Solicitações de mensagens" badge={requests} onClick={() => onView("requests")}>
            <ChatIcon className="h-5 w-5" />
          </NavItem>
        </nav>

        <div className="mb-1 mt-4 flex items-center justify-between px-2">
          <h2 className="text-xs font-semibold text-gray-400">Mensagens diretas</h2>
          <button
            type="button"
            onClick={() => onView("friends")}
            aria-label="Começar uma conversa: escolher um amigo"
            title="Começar uma conversa"
            className="flex h-6 w-6 items-center justify-center rounded-md text-gray-400 outline-none transition hover:bg-surface-700 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            <PlusIcon className="h-4 w-4" />
          </button>
        </div>
        <DmList overview={overview} openChannelId={openChannelId} onOpen={onOpenDirect} />
      </div>
    </div>
  );
}
