// Busca global (Ctrl+K do app): mensagens, pessoas, canais e cargos. O servidor só procura onde a pessoa já pode ler:
// os canais das constelações de que ela participa e as conversas diretas a que ela tem acesso. O texto é comparado sem
// maiúsculas e sem acentos (search/fold.ts).

import { visibleChannels } from "../groups/channelAccess.js";
import { isGuestId } from "../auth/sessions.js";
import { friendIdsOf } from "../friends/friends.js";
import { dmAccess, dmChannelId } from "../friends/dm.js";
import { listGroupsFor } from "../groups/groups.js";
import { nameInGroup } from "../groups/nicknames.js";
import { getAvatar } from "../profile/profile.js";
import type { MessageStore } from "../chat/store.js";
import type { DbStore } from "../storage/database.js";
import type { GroupRecord } from "../storage/types.js";
import { summarizeThread } from "../chat/threadState.js";
import { foldText, matchesHas, parseSearch, snippetAround, type SearchFilters } from "./fold.js";

export const SEARCH_LIMITS = { messages: 20, people: 6, channels: 6, roles: 6, threads: 6 } as const;
/** Com filtro (de:, em:, depois:, antes:, tem:) a busca olha mais mensagens do texto antes de aplicar o filtro. */
const FILTERED_SCAN = 400;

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
  /** Resposta de um tópico: o id da origem e o título do tópico (null = mensagem normal do canal). */
  threadId: number | null;
  threadTitle: string | null;
  createdAt: number;
}

export interface ThreadHit {
  /** O id da mensagem de origem (é também o id do tópico). */
  id: number;
  channelId: string;
  channelName: string;
  groupId: string;
  groupName: string;
  title: string;
  replies: number;
  archived: boolean;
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
  threads: ThreadHit[];
  /** Os filtros entendidos na busca (some quando não há filtro). Com filtro só vêm mensagens. */
  filters?: SearchFilters;
}

const EMPTY = (query: string): SearchResult => ({ query, messages: [], people: [], channels: [], roles: [], threads: [] });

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
  const parsed = parseSearch(rawQuery);
  if (!parsed) return EMPTY(typeof rawQuery === "string" ? rawQuery.trim().slice(0, 64) : "");
  const { text: query, filters, filtered } = parsed;
  const needle = foldText(query);
  const data = db.get();
  const result = EMPTY(query);
  if (filtered) result.filters = filters;

  const groups = listGroupsFor(db, subjectId).filter((g) => !groupId || g.id === groupId);

  // Canais e cargos (nomes). Com filtro a busca é só de mensagens.
  for (const group of filtered ? [] : groups) {
    for (const channel of visibleChannels(group, subjectId)) {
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
  for (const group of filtered ? [] : groups) {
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
  if (!groupId && !filtered) {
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
  for (const group of groups) for (const channel of visibleChannels(group, subjectId)) channelInfo.set(channel.id, { name: channel.name, group, peerId: null });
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

  // em:canal escolhe os canais antes de procurar (mais barato do que filtrar depois).
  if (filters.channel !== null) {
    for (const [id, info] of channelInfo) if (!foldText(info.name).includes(filters.channel)) channelInfo.delete(id);
  }
  const stored = await store.search([...channelInfo.keys()], needle, filtered ? FILTERED_SCAN : SEARCH_LIMITS.messages);
  // Tópicos pelo título (só nas constelações: não há tópico em conversa direta).
  const groupChannels = filtered ? [] : [...channelInfo.entries()].filter(([, info]) => info.group).map(([id]) => id);
  for (const parent of filtered ? [] : await store.searchThreads(groupChannels, needle, SEARCH_LIMITS.threads)) {
    const info = channelInfo.get(parent.channelId);
    if (!info?.group || !parent.thread) continue;
    result.threads.push({ id: parent.id, channelId: parent.channelId, channelName: info.name, groupId: info.group.id, groupName: info.group.name, title: parent.thread.title, replies: parent.thread.replies, archived: summarizeThread(parent.thread).archived });
  }
  // Título dos tópicos das respostas achadas (uma busca por tópico, guardada).
  const titles = new Map<string, string | null>();
  async function titleOf(channelId: string, threadId: number): Promise<string | null> {
    const key = `${channelId}:${threadId}`;
    if (!titles.has(key)) titles.set(key, (await store.get(channelId, threadId))?.thread?.title ?? null);
    return titles.get(key) ?? null;
  }
  for (const message of stored) {
    if (result.messages.length >= SEARCH_LIMITS.messages) break;
    const info = channelInfo.get(message.channelId);
    if (!info) continue;
    if (filters.after !== null && message.createdAt < filters.after) continue;
    if (filters.before !== null && message.createdAt >= filters.before) continue;
    if (!matchesHas(filters.has, message.body, Boolean(message.pinnedAt))) continue;
    const realName = isGuestId(message.authorId) ? message.authorName : (data.users.find((u) => u.id === message.authorId)?.username ?? message.authorName);
    const author = isGuestId(message.authorId) ? message.authorName : info.group ? nameInGroup(info.group, message.authorId, realName) : realName;
    // de:nome vale para o nome mostrado na constelação (apelido) e para o nome da conta.
    if (filters.from !== null && !foldText(author).includes(filters.from) && !foldText(realName).includes(filters.from)) continue;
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
      threadId: message.threadId ?? null,
      threadTitle: message.threadId ? await titleOf(message.channelId, message.threadId) : null,
      createdAt: message.createdAt,
    });
  }
  return result;
}
