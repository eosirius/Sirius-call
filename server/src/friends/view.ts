// O que o app mostra da aba Amigos: cada amigo com status (online, em chamada, offline), prévia da conversa e não lidas.

import { channelIdOfRoom, isChannelRoom } from "../groups/groups.js";
import { subjectOfIdentity } from "../profile/activity.js";
import { getAvatar, getBadge, getBanner, getFrame } from "../profile/profile.js";
import type { DbStore } from "../storage/database.js";
import type { Presence } from "../storage/types.js";
import { dmAccess, dmChannelId, dmState, parseDmChannel } from "./dm.js";
import { customStatusOf, customStatusUntil, type CustomStatusView } from "./customStatus.js";
import { areFriends, blocksOf, FRIEND_LIMITS, incomingOf, isAutoAway, outgoingOf, presenceOf, presenceUntilOf, visibleMode } from "./friends.js";

/** O recorte do que o LiveKit devolve que interessa aqui: as salas e as identidades conectadas. */
export interface CallRoom {
  name: string;
  participants: { identity: string }[];
}

/** Em chamada, online (Disponível), idle (Ausente), dnd (Não perturbar) ou offline (inclui quem está invisível). */
export type FriendStatus = "online" | "idle" | "dnd" | "in-call" | "offline";

/** Onde o amigo está em chamada. Só mostro o canal se quem pergunta é do mesmo grupo; senão é só "em chamada". */
export type FriendCall =
  | { kind: "channel"; groupId: string; groupName: string; channelId: string; channelName: string }
  | { kind: "hidden" };

/** Uma pessoa numa lista (pedido, bloqueio). */
export interface PersonView {
  id: string;
  name: string;
  avatar: string | null;
  frame: string | null;
  badge: string | null;
  /** Quando o pedido foi feito, ou o bloqueio. */
  at: number;
}

export interface FriendView {
  id: string;
  name: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  status: FriendStatus;
  /** Status personalizado (null se não tem, venceu ou a pessoa está invisível). */
  customStatus: CustomStatusView | null;
  call: FriendCall | null;
  /** Desde quando são amigos. */
  since: number;
  dm: {
    channelId: string;
    unread: number;
    lastAt: number | null;
    lastAuthorId: string | null;
    lastBody: string | null;
  };
}

/** Uma solicitação de mensagem recebida: alguém que não é amigo escreveu e espera a resposta (aceitar ou recusar). */
export interface MessageRequestView extends PersonView {
  channelId: string;
  /** Começo da última mensagem. */
  lastBody: string;
  unread: number;
}

/** Uma conversa direta com quem não é amigo: solicitação aceita, ou a que eu mandei e ainda espera resposta. */
export interface ConversationView {
  id: string;
  name: string;
  avatar: string | null;
  banner: string | null;
  frame: string | null;
  badge: string | null;
  channelId: string;
  state: "accepted" | "sent";
  unread: number;
  lastAt: number | null;
  lastAuthorId: string | null;
  lastBody: string | null;
}

export interface FriendsOverview {
  /** Como eu apareço para os amigos. */
  presence: Presence;
  /** Quando esse modo vence e eu volto a "online" (ms), ou null se vale até eu mudar. */
  presenceUntil: number | null;
  /** O "Ausente" atual veio da inatividade (o app volta a Disponível sozinho quando eu mexo). */
  presenceAuto: boolean;
  /** O MEU status personalizado e quando vence (ms) ou null. */
  customStatus: CustomStatusView | null;
  customStatusUntil: number | null;
  friends: FriendView[];
  /** O máximo de amigos por pessoa (o app mostra "n/100" e bloqueia os botões ao chegar nele). */
  friendLimit: number;
  incoming: PersonView[];
  outgoing: PersonView[];
  blocked: PersonView[];
  /** Solicitações de mensagem recebidas (de quem não é amigo). */
  messageRequests: MessageRequestView[];
  /** Conversas com quem não é amigo: solicitações aceitas e as que eu mandei. */
  conversations: ConversationView[];
  /** Total que o dock mostra no selo: pedidos recebidos e mensagens não lidas. */
  attention: number;
}

const STATUS_ORDER: Record<FriendStatus, number> = { "in-call": 0, online: 1, idle: 2, dnd: 3, offline: 4 };

function nameOf(db: DbStore, id: string): string {
  return db.get().users.find((u) => u.id === id)?.username ?? "(conta removida)";
}

function person(db: DbStore, id: string, at: number): PersonView {
  const who = { kind: "user" as const, subjectId: id };
  return { id, name: nameOf(db, id), avatar: getAvatar(db, who), frame: getFrame(db, who), badge: getBadge(db, who), at };
}

/** Em que sala o amigo está agora (a primeira que achar), ou null. */
function roomOf(rooms: CallRoom[], id: string): CallRoom | null {
  return rooms.find((r) => r.participants.some((p) => subjectOfIdentity(p.identity) === id)) ?? null;
}

function callFor(db: DbStore, viewerId: string, room: CallRoom): FriendCall {
  if (!isChannelRoom(room.name)) return { kind: "hidden" }; // sala rápida: o nome dela é o segredo de quem entra
  const channelId = channelIdOfRoom(room.name);
  for (const group of db.get().groups) {
    const channel = group.channels.find((c) => c.id === channelId);
    if (!channel) continue;
    if (!group.memberIds.includes(viewerId)) return { kind: "hidden" };
    return { kind: "channel", groupId: group.id, groupName: group.name, channelId: channel.id, channelName: channel.name };
  }
  return { kind: "hidden" };
}

/**
 * Monta a aba Amigos de `me`. `isOnline` diz se a pessoa está com o app aberto agora (as conexões de tempo real);
 * `rooms` são as salas do LiveKit (vazio se o LiveKit não respondeu). Quem está invisível aparece offline, mesmo em chamada.
 */
export function buildFriendsOverview(
  db: DbStore,
  me: string,
  rooms: CallRoom[],
  isOnline: (id: string) => boolean
): FriendsOverview {
  const friends: FriendView[] = db
    .get()
    .friendships.filter((f) => f.status === "accepted" && (f.a === me || f.b === me))
    .map((f) => {
      const id = f.a === me ? f.b : f.a;
      const who = { kind: "user" as const, subjectId: id };
      const mode = presenceOf(db, id);
      const hidden = mode === "invisible";
      const room = hidden ? null : roomOf(rooms, id);
      const status: FriendStatus = hidden ? "offline" : room ? "in-call" : isOnline(id) ? visibleMode(mode) : "offline";
      const channelId = dmChannelId(me, id);
      const state = dmState(db, channelId);
      return {
        id,
        name: nameOf(db, id),
        avatar: getAvatar(db, who),
        banner: getBanner(db, who),
        frame: getFrame(db, who),
        badge: getBadge(db, who),
        status,
        customStatus: hidden ? null : customStatusOf(db, id),
        call: room ? callFor(db, me, room) : null,
        since: f.acceptedAt ?? f.createdAt,
        dm: {
          channelId,
          unread: state?.unread[me] ?? 0,
          lastAt: state ? state.lastAt : null,
          lastAuthorId: state ? state.lastAuthorId : null,
          lastBody: state ? state.lastBody : null,
        },
      };
    })
    .sort((x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status] || x.name.localeCompare(y.name, "pt-BR", { sensitivity: "base" }));

  const incoming = incomingOf(db, me).map((f) => person(db, f.requesterId, f.createdAt));
  const outgoing = outgoingOf(db, me).map((f) => person(db, f.a === me ? f.b : f.a, f.createdAt));
  const blocked = blocksOf(db, me).map((b) => person(db, b.blockedId, b.createdAt));
  // Conversas fora da amizade: as solicitações (a decidir) e as conversas aceitas ou enviadas.
  const messageRequests: MessageRequestView[] = [];
  const conversations: ConversationView[] = [];
  for (const [channelId, state] of Object.entries(db.get().dms)) {
    const pair = parseDmChannel(channelId);
    if (!pair || !pair.includes(me) || !state.request || state.lastId === 0) continue;
    const peer = pair[0] === me ? pair[1] : pair[0];
    if (areFriends(db, me, peer)) continue;
    const access = dmAccess(db, me, channelId);
    if (!access) continue;
    const who = { kind: "user" as const, subjectId: peer };
    if (access.mode === "pending-receiver") {
      messageRequests.push({ ...person(db, peer, state.lastAt), channelId, lastBody: state.lastBody, unread: state.unread[me] ?? 0 });
    } else if (access.mode === "accepted" || access.mode === "pending-sender") {
      conversations.push({
        id: peer,
        name: nameOf(db, peer),
        avatar: getAvatar(db, who),
        banner: getBanner(db, who),
        frame: getFrame(db, who),
        badge: getBadge(db, who),
        channelId,
        state: access.mode === "accepted" ? "accepted" : "sent",
        unread: state.unread[me] ?? 0,
        lastAt: state.lastAt,
        lastAuthorId: state.lastAuthorId,
        lastBody: state.lastBody,
      });
    }
  }
  messageRequests.sort((x, y) => y.at - x.at);
  conversations.sort((x, y) => (y.lastAt ?? 0) - (x.lastAt ?? 0));
  const unread = friends.reduce((sum, f) => sum + f.dm.unread, 0) + conversations.reduce((sum, c) => sum + c.unread, 0);

  return {
    presence: presenceOf(db, me),
    presenceUntil: presenceUntilOf(db, me),
    presenceAuto: isAutoAway(db, me),
    customStatus: customStatusOf(db, me),
    customStatusUntil: customStatusUntil(db, me),
    friends,
    friendLimit: FRIEND_LIMITS.friends,
    incoming: incoming.sort((x, y) => y.at - x.at),
    outgoing: outgoing.sort((x, y) => y.at - x.at),
    blocked: blocked.sort((x, y) => y.at - x.at),
    messageRequests,
    conversations,
    attention: incoming.length + messageRequests.length + unread,
  };
}
