import type { DbStore } from "../storage/database.js";
import type { ChannelRecord, GroupRecord } from "../storage/types.js";
import { isGuestId, newId } from "../auth/sessions.js";
import { fail, ok, type GroupResult } from "./result.js";

export type { GroupError, GroupResult } from "./result.js";

/** Limites para o servidor de um grupo de amigos não crescer sem controle. */
export const GROUP_LIMITS = {
  groupsPerOwner: 10,
  channelsPerGroup: 20,
  membersPerGroup: 25,
} as const;

export const DEFAULT_CHANNEL_NAME = "Geral";

// ---- Nome da sala de chamada de um canal --------------------------------------------------------
// Usamos ":", caractere que nunca sobra no nome de uma sala digitada à mão (o servidor só deixa letras,
// números, "-" e "_"). Assim ninguém consegue entrar num canal de grupo digitando o nome dele.

const CHANNEL_ROOM_PREFIX = "ch:";

export function channelRoomName(channelId: string): string {
  return `${CHANNEL_ROOM_PREFIX}${channelId}`;
}

/** O id do canal a partir do nome da sala de chamada dele ("ch:abc" -> "abc"). */
export function channelIdOfRoom(roomName: string): string {
  return roomName.startsWith(CHANNEL_ROOM_PREFIX) ? roomName.slice(CHANNEL_ROOM_PREFIX.length) : roomName;
}

export function isChannelRoom(roomName: string): boolean {
  return roomName.startsWith(CHANNEL_ROOM_PREFIX);
}

// ---- Consultas ----------------------------------------------------------------------------------

/** Grupos dos quais a pessoa participa, do mais antigo para o mais novo. */
export function listGroupsFor(db: DbStore, subjectId: string): GroupRecord[] {
  return db
    .get()
    .groups.filter((g) => g.memberIds.includes(subjectId))
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** Acha um canal, mas só se a pessoa for membro do grupo dele. Para quem não é, é como se não existisse. */
export function findChannelForMember(
  db: DbStore,
  subjectId: string,
  channelId: string
): { group: GroupRecord; channel: ChannelRecord } | null {
  for (const group of db.get().groups) {
    if (!group.memberIds.includes(subjectId)) continue;
    const channel = group.channels.find((c) => c.id === channelId);
    if (channel) return { group, channel };
  }
  return null;
}

// ---- Alterações ---------------------------------------------------------------------------------

export async function createGroup(
  db: DbStore,
  ownerId: string,
  name: string,
  now: number = Date.now()
): Promise<GroupResult<GroupRecord>> {
  return db.update((data) => {
    if (data.groups.filter((g) => g.ownerId === ownerId).length >= GROUP_LIMITS.groupsPerOwner) {
      return fail("limit");
    }
    const group: GroupRecord = {
      id: newId("grp"),
      name,
      ownerId,
      memberIds: [ownerId],
      channels: [{ id: newId("chn"), name: DEFAULT_CHANNEL_NAME, createdAt: now }],
      createdAt: now,
    };
    data.groups.push(group);
    return ok(group);
  });
}

/** Procura o grupo e confere se quem pede é o dono. Quem nem é membro recebe "not-found". */
export function ownedGroup(groups: GroupRecord[], ownerId: string, groupId: string): GroupResult<GroupRecord> {
  const group = groups.find((g) => g.id === groupId && g.memberIds.includes(ownerId));
  if (!group) return fail("not-found");
  if (group.ownerId !== ownerId) return fail("forbidden");
  return ok(group);
}

export async function createChannel(
  db: DbStore,
  ownerId: string,
  groupId: string,
  name: string,
  now: number = Date.now()
): Promise<GroupResult<ChannelRecord>> {
  return db.update((data) => {
    const found = ownedGroup(data.groups, ownerId, groupId);
    if (!found.ok) return found;
    if (found.value.channels.length >= GROUP_LIMITS.channelsPerGroup) return fail("limit");

    const channel: ChannelRecord = { id: newId("chn"), name, createdAt: now };
    found.value.channels.push(channel);
    return ok(channel);
  });
}

/** Remove um canal. Devolve o nome da sala dele, para o servidor poder desconectar quem estiver dentro. */
export async function deleteChannel(
  db: DbStore,
  ownerId: string,
  groupId: string,
  channelId: string
): Promise<GroupResult<{ roomName: string }>> {
  return db.update((data) => {
    const found = ownedGroup(data.groups, ownerId, groupId);
    if (!found.ok) return found;

    const group = found.value;
    if (!group.channels.some((c) => c.id === channelId)) return fail("not-found");
    if (group.channels.length <= 1) return fail("last-channel");

    group.channels = group.channels.filter((c) => c.id !== channelId);
    return ok({ roomName: channelRoomName(channelId) });
  });
}

/** Apaga o grupo. Devolve as salas dos canais para desconectar quem estiver dentro. */
export async function deleteGroup(
  db: DbStore,
  ownerId: string,
  groupId: string
): Promise<GroupResult<{ roomNames: string[] }>> {
  return db.update((data) => {
    const found = ownedGroup(data.groups, ownerId, groupId);
    if (!found.ok) return found;

    const roomNames = found.value.channels.map((c) => channelRoomName(c.id));
    data.groups = data.groups.filter((g) => g.id !== groupId);
    data.invites = data.invites.filter((i) => i.groupId !== groupId); // convites do grupo apagado morrem junto
    return ok({ roomNames });
  });
}

/** Sair de um grupo. O dono não sai (ele apaga o grupo). */
export async function leaveGroup(db: DbStore, subjectId: string, groupId: string): Promise<GroupResult<true>> {
  return db.update((data) => {
    const group = data.groups.find((g) => g.id === groupId && g.memberIds.includes(subjectId));
    if (!group) return fail("not-found");
    if (group.ownerId === subjectId) return fail("owner-leave");

    group.memberIds = group.memberIds.filter((id) => id !== subjectId);
    return ok(true as const);
  });
}

/**
 * Tira dos grupos os convidados cuja sessão já acabou. Convidado é temporário: sem isto, os grupos
 * ficariam cheios de "fantasmas" que nunca mais voltam. Devolve quantos foram removidos.
 */
export async function pruneGuestMembers(db: DbStore, now: number = Date.now()): Promise<number> {
  const activeGuests = new Set(
    db
      .get()
      .sessions.filter((s) => s.kind === "guest" && s.expiresAt > now)
      .map((s) => s.subjectId)
  );
  const isStale = (id: string) => isGuestId(id) && !activeGuests.has(id);

  // Só mexe no arquivo se houver mesmo algo a remover.
  if (!db.get().groups.some((g) => g.memberIds.some(isStale))) return 0;

  return db.update((data) => {
    let removed = 0;
    for (const group of data.groups) {
      const before = group.memberIds.length;
      group.memberIds = group.memberIds.filter((id) => !isStale(id));
      removed += before - group.memberIds.length;
    }
    return removed;
  });
}
