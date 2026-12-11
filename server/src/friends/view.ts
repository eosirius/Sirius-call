// O que o app mostra da aba Amigos: cada amigo com status (online, em chamada, offline), prévia da conversa e não lidas.

import { channelIdOfRoom, isChannelRoom } from "../groups/groups.js";
import { subjectOfIdentity } from "../profile/activity.js";
import { getAvatar, getBadge, getBanner, getFrame } from "../profile/profile.js";
import type { DbStore } from "../storage/database.js";
import type { Presence } from "../storage/types.js";
import { dmChannelId, dmState } from "./dm.js";
import { blocksOf, FRIEND_LIMITS, incomingOf, outgoingOf, presenceOf } from "./friends.js";

/** O recorte do que o LiveKit devolve que interessa aqui: as salas e as identidades conectadas. */
export interface CallRoom {
  name: string;
  participants: { identity: string }[];
}

export type FriendStatus = "online" | "in-call" | "offline";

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

export interface FriendsOverview {
  /** Como eu apareço para os amigos. */
  presence: Presence;
  friends: FriendView[];
  /** O máximo de amigos por pessoa (o app mostra "n/100" e bloqueia os botões ao chegar nele). */
  friendLimit: number;
  incoming: PersonView[];
  outgoing: PersonView[];
  blocked: PersonView[];
  /** Total que o dock mostra no selo: pedidos recebidos e mensagens não lidas. */
  attention: number;
}

const STATUS_ORDER: Record<FriendStatus, number> = { "in-call": 0, online: 1, offline: 2 };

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
      const hidden = presenceOf(db, id) === "invisible";
      const room = hidden ? null : roomOf(rooms, id);
      const status: FriendStatus = hidden ? "offline" : room ? "in-call" : isOnline(id) ? "online" : "offline";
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
  const unread = friends.reduce((sum, f) => sum + f.dm.unread, 0);

  return {
    presence: presenceOf(db, me),
    friends,
    friendLimit: FRIEND_LIMITS.friends,
    incoming: incoming.sort((x, y) => y.at - x.at),
    outgoing: outgoing.sort((x, y) => y.at - x.at),
    blocked: blocked.sort((x, y) => y.at - x.at),
    attention: incoming.length + unread,
  };
}
