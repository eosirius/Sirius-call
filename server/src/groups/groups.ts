import type { DbStore } from "../storage/database.js";
import type { ChannelRecord, GroupRecord } from "../storage/types.js";
import { isGuestId, newId } from "../auth/sessions.js";
import { fail, ok, type GroupResult } from "./result.js";
import { can, isAssignableRole, MAX_MODERATORS, outranks, roleOf, type AssignableRole, type Permission, type Role } from "./roles.js";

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

/**
 * Procura o grupo e confere se o cargo de quem pede tem a permissão. Quem nem é membro recebe "not-found"
 * (o grupo "não existe" para ele); membro sem a permissão recebe "forbidden". Devolve também o cargo, para
 * quem chama poder aplicar a regra de hierarquia sobre o alvo.
 */
export function authorizedGroup(
  groups: GroupRecord[],
  actorId: string,
  groupId: string,
  permission: Permission
): GroupResult<{ group: GroupRecord; role: Role }> {
  const group = groups.find((g) => g.id === groupId);
  const role = group ? roleOf(group, actorId) : null;
  if (!group || !role) return fail("not-found");
  if (!can(role, permission)) return fail("forbidden");
  return ok({ group, role });
}

/** Tira uma pessoa do grupo (membro e Oficial). Quem chama já conferiu tudo. */
function removeMember(group: GroupRecord, subjectId: string): void {
  group.memberIds = group.memberIds.filter((id) => id !== subjectId);
  if (group.moderatorIds) group.moderatorIds = group.moderatorIds.filter((id) => id !== subjectId);
}

export async function createChannel(
  db: DbStore,
  actorId: string,
  groupId: string,
  name: string,
  now: number = Date.now()
): Promise<GroupResult<ChannelRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.create");
    if (!found.ok) return found;
    if (found.value.group.channels.length >= GROUP_LIMITS.channelsPerGroup) return fail("limit");

    const channel: ChannelRecord = { id: newId("chn"), name, createdAt: now };
    found.value.group.channels.push(channel);
    return ok(channel);
  });
}

/** Remove um canal. Devolve o nome da sala dele, para o servidor poder desconectar quem estiver dentro. */
export async function deleteChannel(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string
): Promise<GroupResult<{ roomName: string }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.delete");
    if (!found.ok) return found;

    const group = found.value.group;
    if (!group.channels.some((c) => c.id === channelId)) return fail("not-found");
    if (group.channels.length <= 1) return fail("last-channel");

    group.channels = group.channels.filter((c) => c.id !== channelId);
    return ok({ roomName: channelRoomName(channelId) });
  });
}

/** Apaga o grupo. Devolve as salas dos canais para desconectar quem estiver dentro. */
export async function deleteGroup(
  db: DbStore,
  actorId: string,
  groupId: string
): Promise<GroupResult<{ roomNames: string[] }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "group.delete");
    if (!found.ok) return found;

    const roomNames = found.value.group.channels.map((c) => channelRoomName(c.id));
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

    removeMember(group, subjectId);
    return ok(true as const);
  });
}

/**
 * A regra comum de toda moderação sobre uma pessoa: quem pede precisa da permissão, o alvo precisa ser do grupo,
 * não pode ser o próprio ator e precisa ter nível estritamente menor.
 */
function moderationTarget(
  groups: GroupRecord[],
  actorId: string,
  groupId: string,
  targetId: string,
  permission: Permission
): GroupResult<GroupRecord> {
  const found = authorizedGroup(groups, actorId, groupId, permission);
  if (!found.ok) return found;
  const { group, role } = found.value;

  const targetRole = roleOf(group, targetId);
  if (!targetRole) return fail("not-found");
  if (targetId === actorId) return fail("self");
  if (!outranks(role, targetRole)) return fail("hierarchy");
  return ok(group);
}

/**
 * EXPULSAR DA CONSTELAÇÃO: tira a pessoa do grupo (ela perde o acesso aos canais e ao chat e o cargo, se tinha).
 * Só volta com um convite válido. Exige "members.kick" e nível estritamente maior que o do alvo.
 * Devolve as salas dos canais, para o servidor desconectar a pessoa se ela estiver numa chamada.
 */
export async function kickMember(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string
): Promise<GroupResult<{ roomNames: string[] }>> {
  return db.update((data) => {
    const found = moderationTarget(data.groups, actorId, groupId, targetId, "members.kick");
    if (!found.ok) return found;

    removeMember(found.value, targetId);
    return ok({ roomNames: found.value.channels.map((c) => channelRoomName(c.id)) });
  });
}

/**
 * EXPULSAR DA CHAMADA: só confere a permissão ("calls.disconnect") e o nível, sem alterar nada nos dados:
 * a pessoa continua na constelação e pode entrar de novo quando quiser. Devolve as salas do grupo, onde o
 * servidor procura e desconecta a pessoa.
 */
export function disconnectFromCall(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string
): GroupResult<{ roomNames: string[] }> {
  const found = moderationTarget(db.get().groups, actorId, groupId, targetId, "calls.disconnect");
  if (!found.ok) return found;
  return ok({ roomNames: found.value.channels.map((c) => channelRoomName(c.id)) });
}

/**
 * Dá ou tira o cargo de Oficial. Só quem tem "roles.manage" (o Comandante), só em quem ele supera em nível,
 * nunca em convidados e com um teto de Oficiais por constelação. Repetir o mesmo cargo não muda nada.
 */
export async function setMemberRole(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string,
  newRole: AssignableRole
): Promise<GroupResult<{ role: AssignableRole }>> {
  if (!isAssignableRole(newRole)) return fail("forbidden");
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group, role } = found.value;

    const targetRole = roleOf(group, targetId);
    if (!targetRole) return fail("not-found");
    if (targetId === actorId) return fail("self");
    if (!outranks(role, targetRole)) return fail("hierarchy");
    if (newRole === "moderator" && isGuestId(targetId)) return fail("guest");

    const moderators = [...new Set(group.moderatorIds ?? [])].filter((id) => roleOf(group, id) === "moderator"); // sem repetidos nem ids que já não valem
    if (newRole === "moderator") {
      if (!moderators.includes(targetId)) {
        if (moderators.length >= MAX_MODERATORS) return fail("limit");
        moderators.push(targetId);
      }
    } else {
      moderators.splice(0, moderators.length, ...moderators.filter((id) => id !== targetId));
    }
    group.moderatorIds = moderators; // também faxina ids que já não valiam (saíram, etc.)
    return ok({ role: newRole });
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
      for (const id of group.memberIds.filter(isStale)) removeMember(group, id);
      removed += before - group.memberIds.length;
    }
    return removed;
  });
}
