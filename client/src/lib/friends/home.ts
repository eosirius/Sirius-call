import type { FriendStatus, FriendsOverview } from "../api";

/**
 * A tela inicial de Amigos (como a página inicial do Discord): "friends" é a página de Amigos, "requests" são as
 * solicitações de mensagem e "dms" é a lista de mensagens diretas (só no celular; no computador ela fica na lateral).
 */
export type HomeView = "friends" | "requests" | "dms";

/** Uma conversa direta da lista lateral (amigo com mensagens, ou conversa com quem não é amigo). */
export interface DmItem {
  id: string;
  channelId: string;
  name: string;
  avatar: string | null;
  frame: string | null;
  badge: string | null;
  /** Só amigos têm status; quem não é amigo fica sem bolinha. */
  status: FriendStatus | null;
  unread: number;
  lastAt: number;
  lastBody: string | null;
  lastAuthorId: string | null;
  /** "Solicitação enviada" (a pessoa ainda não aceitou). */
  pending: boolean;
}

/** As conversas diretas para a lista lateral: mais recentes primeiro (quem tem mensagem não lida sobe junto). */
export function buildDmList(overview: FriendsOverview | null): DmItem[] {
  if (!overview) return [];
  const items: DmItem[] = [];
  for (const f of overview.friends) {
    if (f.dm.lastBody === null && f.dm.unread === 0) continue;
    items.push({
      id: f.id,
      channelId: f.dm.channelId,
      name: f.name,
      avatar: f.avatar,
      frame: f.frame,
      badge: f.badge,
      status: f.status,
      unread: f.dm.unread,
      lastAt: f.dm.lastAt ?? 0,
      lastBody: f.dm.lastBody,
      lastAuthorId: f.dm.lastAuthorId,
      pending: false,
    });
  }
  for (const c of overview.conversations) {
    items.push({
      id: c.id,
      channelId: c.channelId,
      name: c.name,
      avatar: c.avatar,
      frame: c.frame,
      badge: c.badge,
      status: null,
      unread: c.unread,
      lastAt: c.lastAt ?? 0,
      lastBody: c.lastBody,
      lastAuthorId: c.lastAuthorId,
      pending: c.state === "sent",
    });
  }
  return items.sort((a, b) => b.lastAt - a.lastAt || a.name.localeCompare(b.name, "pt-BR"));
}
