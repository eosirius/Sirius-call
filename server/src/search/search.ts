// Busca global (Ctrl+K do app): mensagens, pessoas, canais e cargos. O servidor só procura onde a pessoa já pode ler:
// os canais das constelações de que ela participa e as conversas diretas a que ela tem acesso. O texto é comparado sem
// maiúsculas e sem acentos (search/fold.ts).

import { isGuestId } from "../auth/sessions.js";
import { friendIdsOf } from "../friends/friends.js";
import { dmAccess, dmChannelId } from "../friends/dm.js";
import { listGroupsFor } from "../groups/groups.js";
import { nameInGroup } from "../groups/nicknames.js";
import { getAvatar } from "../profile/profile.js";
import type { MessageStore } from "../chat/store.js";
import type { DbStore } from "../storage/database.js";
import type { GroupRecord } from "../storage/types.js";
import { foldText, parseQuery, snippetAround } from "./fold.js";

export const SEARCH_LIMITS = { messages: 20, people: 6, channels: 6, roles: 6 } as const;

export interface MessageHit {
  id: number;
  channelId: string;
  /** Nome do canal ("geral") ou, numa conversa direta, o nome da outra pessoa. */
  channelName: string;
  groupId: string | null;
  groupName: string | null;
  /** true = conversa direta. */
  direct: boolean;
  authorId: string;
  authorName: string;
  avatar: string | null;
  /** O trecho do texto em volta do que foi achado. */
  snippet: string;
  createdAt: number;
}

export interface PersonHit {
  id: string;
  name: string;
  avatar: string | null;
  groupId: string | null;
  groupName: string | null;
  /** Amigo (tem conversa direta). */
  friend: boolean;
}

export interface ChannelHit {
  channelId: string;
  name: string;
  groupId: string;
  groupName: string;
}

export interface RoleHit {
  roleId: string;
  name: string;
  color: string | null;
  icon: string | null;
  groupId: string;
  groupName: string;
}

export interface SearchResult {
  query: string;
  messages: MessageHit[];
  people: PersonHit[];
  channels: ChannelHit[];
  roles: RoleHit[];
}

const EMPTY = (query: string): SearchResult => ({ query, messages: [], people: [], channels: [], roles: [] });

/** O nome de alguém dentro de uma constelação (apelido, nome da conta ou nome do convidado); null = conta que não existe mais. */
function memberName(db: DbStore, group: GroupRecord, id: string): { name: string; real: string } | null {
  const data = db.get();
  const real = isGuestId(id) ? (data.sessions.find((s) => s.subjectId === id)?.displayName ?? null) : (data.users.find((u) => u.id === id)?.username ?? null);
  if (real === null) return null;
  return { name: isGuestId(id) ? real : nameInGroup(group, id, real), real };
}

/**
 * Procura `rawQuery` para `subjectId`. `groupId` (opcional) limita tudo a uma constelação (e tira as conversas diretas).
 * Texto curto demais (menos de 2 letras) devolve tudo vazio.
 */
export async function searchAll(db: DbStore, store: MessageStore, subjectId: string, rawQuery: unknown, groupId?: string): Promise<SearchResult> {
  const query = parseQuery(rawQuery);
  if (!query) return EMPTY(typeof rawQuery === "string" ? rawQuery.trim().slice(0, 64) : "");
  const needle = foldText(query);
  const data = db.get();
  const result = EMPTY(query);

  const groups = listGroupsFor(db, subjectId).filter((g) => !groupId || g.id === groupId);

  // Canais e cargos (nomes).
  for (const group of groups) {
    for (const channel of group.channels) {
      if (foldText(channel.name).includes(needle) && result.channels.length < SEARCH_LIMITS.channels) {
        result.channels.push({ channelId: channel.id, name: channel.name, groupId: group.id, groupName: group.name });
      }
    }
    for (const role of group.roles ?? []) {
      if (foldText(role.name).includes(needle) && result.roles.length < SEARCH_LIMITS.roles) {
        result.roles.push({ roleId: role.id, name: role.name, color: role.color, icon: role.icon, groupId: group.id, groupName: group.name });
      }
    }
  }

  // Pessoas: membros das minhas constelações (pelo nome mostrado ou pelo nome da conta) e amigos. Cada pessoa aparece uma vez.
  const seen = new Set<string>([subjectId]);
  const friends = new Set(isGuestId(subjectId) ? [] : friendIdsOf(db, subjectId));
  for (const group of groups) {
    for (const id of group.memberIds) {
      if (seen.has(id) || result.people.length >= SEARCH_LIMITS.people) continue;
      const names = memberName(db, group, id);
      if (!names) continue;
      if (!foldText(names.name).includes(needle) && !foldText(names.real).includes(needle)) continue;
      seen.add(id);
      result.people.push({
        id,
        name: names.name,
        avatar: getAvatar(db, { kind: isGuestId(id) ? "guest" : "user", subjectId: id }),
        groupId: group.id,
        groupName: group.name,
        friend: friends.has(id),
      });
    }
  }
  if (!groupId) {
    for (const id of friends) {
      if (seen.has(id) || result.people.length >= SEARCH_LIMITS.people) continue;
      const username = data.users.find((u) => u.id === id)?.username;
      if (!username || !foldText(username).includes(needle)) continue;
      seen.add(id);
      result.people.push({ id, name: username, avatar: getAvatar(db, { kind: "user", subjectId: id }), groupId: null, groupName: null, friend: true });
    }
  }

  // Mensagens: canais das minhas constelações e conversas diretas a que tenho acesso (com conversa de verdade).
  const channelInfo = new Map<string, { name: string; group: GroupRecord | null; peerId: string | null }>();
  for (const group of groups) for (const channel of group.channels) channelInfo.set(channel.id, { name: channel.name, group, peerId: null });
  if (!groupId && !isGuestId(subjectId)) {
    const candidates = new Set<string>(friendIdsOf(db, subjectId).map((id) => dmChannelId(subjectId, id)));
    for (const id of Object.keys(data.dms)) candidates.add(id);
    for (const id of candidates) {
      const access = dmAccess(db, subjectId, id);
      if (!access || access.mode === "new") continue;
      const peer = data.users.find((u) => u.id === access.peerId);
      if (peer) channelInfo.set(id, { name: peer.username, group: null, peerId: access.peerId });
    }
  }

  const stored = await store.search([...channelInfo.keys()], needle, SEARCH_LIMITS.messages);
  for (const message of stored) {
    const info = channelInfo.get(message.channelId);
    if (!info) continue;
    const author = isGuestId(message.authorId)
      ? message.authorName
      : info.group
        ? nameInGroup(info.group, message.authorId, data.users.find((u) => u.id === message.authorId)?.username ?? message.authorName)
        : (data.users.find((u) => u.id === message.authorId)?.username ?? message.authorName);
    result.messages.push({
      id: message.id,
      channelId: message.channelId,
      channelName: info.name,
      groupId: info.group?.id ?? null,
      groupName: info.group?.name ?? null,
      direct: info.peerId !== null,
      authorId: message.authorId,
      authorName: author,
      avatar: getAvatar(db, { kind: isGuestId(message.authorId) ? "guest" : "user", subjectId: message.authorId }),
      snippet: snippetAround(message.body, needle),
      createdAt: message.createdAt,
    });
  }
  return result;
}
