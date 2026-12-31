import type { DbStore } from "../storage/database.js";
import type { BanRecord, ChannelRecord, GroupRecord, MemberJoin } from "../storage/types.js";
import { canHaveUserLimit } from "./capacity.js";
import { canViewChannel, describeAccess, normalizeShape } from "./channelAccess.js";
import { isGuestId, newId } from "../auth/sessions.js";
import { displayNameOf, pushAudit } from "./audit.js";
import { iconPhotoKey } from "./icons.js";
import { fail, ok, type GroupResult } from "./result.js";
import { can, isAssignableRole, MAX_MODERATORS, outranks, roleOf, standingOf, type AssignableRole, type Permission, type Standing } from "./roles.js";

export type { GroupError, GroupResult } from "./result.js";

/** Limites para o servidor de um grupo de amigos não crescer sem controle. */
export const GROUP_LIMITS = {
  groupsPerOwner: 10,
  channelsPerGroup: 40,
  membersPerGroup: 25,
  bansPerGroup: 100,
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

/** Acha um canal, mas só se a pessoa for membro do grupo dele e enxergar o canal (canal de texto privado: groups/channelAccess.ts). Para quem não, é como se não existisse. */
export function findChannelForMember(
  db: DbStore,
  subjectId: string,
  channelId: string
): { group: GroupRecord; channel: ChannelRecord } | null {
  for (const group of db.get().groups) {
    if (!group.memberIds.includes(subjectId)) continue;
    const channel = group.channels.find((c) => c.id === channelId);
    if (channel && canViewChannel(group, channel, subjectId)) return { group, channel };
  }
  return null;
}

// ---- Alterações ---------------------------------------------------------------------------------

export async function createGroup(
  db: DbStore,
  ownerId: string,
  name: string,
  now: number = Date.now(),
  icon: string | null = null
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
      ...(icon ? { icon } : {}),
      memberInfo: { [ownerId]: { joinedAt: now, via: "creator" } },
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
): GroupResult<{ group: GroupRecord; role: Standing }> {
  const group = groups.find((g) => g.id === groupId);
  const role = group ? standingOf(group, actorId) : null;
  if (!group || !role) return fail("not-found");
  if (!can(role, permission)) return fail("forbidden");
  return ok({ group, role });
}

/** Tira uma pessoa do grupo (membro e Oficial). Quem chama já conferiu tudo. */
function removeMember(group: GroupRecord, subjectId: string): void {
  group.memberIds = group.memberIds.filter((id) => id !== subjectId);
  if (group.moderatorIds) group.moderatorIds = group.moderatorIds.filter((id) => id !== subjectId);
  // Quem sai e volta é uma entrada nova: o registro de quando/como entrou não sobra.
  if (group.memberInfo) delete group.memberInfo[subjectId];
  // O apelido também vai embora: quem volta começa sem ele.
  if (group.nicknames) delete group.nicknames[subjectId];
  // E os cargos personalizados também: quem volta começa sem eles.
  if (group.roleAssignments) delete group.roleAssignments[subjectId];
  // E o lugar nos palcos (convite para falar, fila de "levantar mão"): quem volta começa na plateia.
  for (const channel of group.channels) {
    const stage = channel.stage;
    if (!stage) continue;
    if (stage.speakers) stage.speakers = stage.speakers.filter((id) => id !== subjectId);
    if (stage.benched) stage.benched = stage.benched.filter((id) => id !== subjectId);
    if (stage.queue) stage.queue = stage.queue.filter((e) => e.id !== subjectId);
  }
}

/** Anota quando e como a pessoa entrou (chame dentro de `db.update`, logo depois de pô-la em `memberIds`). */
export function recordJoin(group: GroupRecord, subjectId: string, join: MemberJoin): void {
  group.memberInfo = { ...(group.memberInfo ?? {}), [subjectId]: join };
}

/** Nome e foto da constelação, que só o Comandante muda. `icon` undefined = não mexe; null = tira a foto (volta à figura de constelação). */
export interface GroupEdit {
  name?: string;
  icon?: string | null;
}

/**
 * Edita nome e/ou foto da constelação. Exige "group.edit" (só o Comandante). Devolve a chave da foto que deixou de ser usada
 * (se a anterior era um arquivo enviado), para quem chama apagar o arquivo.
 */
export async function updateGroup(
  db: DbStore,
  actorId: string,
  groupId: string,
  edit: GroupEdit,
  now: number = Date.now()
): Promise<GroupResult<{ previousPhotoKey: string | null }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "group.edit");
    if (!found.ok) return found;
    const { group } = found.value;

    const changed: string[] = [];
    let previousPhotoKey: string | null = null;
    if (edit.name !== undefined && edit.name !== group.name) {
      group.name = edit.name;
      changed.push("nome");
    }
    if (edit.icon !== undefined && (edit.icon ?? null) !== (group.icon ?? null)) {
      const previous = iconPhotoKey(group.icon);
      if (previous && previous !== iconPhotoKey(edit.icon)) previousPhotoKey = previous;
      if (edit.icon === null) delete group.icon;
      else group.icon = edit.icon;
      changed.push("foto");
    }
    if (changed.length > 0) pushAudit(data, group, { at: now, action: "group.edit", actorId, detail: changed.join(" e ") });
    return ok({ previousPhotoKey });
  });
}

export async function createChannel(
  db: DbStore,
  actorId: string,
  groupId: string,
  name: string,
  now: number = Date.now(),
  /** Canal de palco: `{ type: "stage", stage }` (veja groups/stage.ts `newStageRecord`). */
  extra: Pick<ChannelRecord, "type" | "stage" | "linkedChannelId" | "private" | "allowedRoles"> = {}
): Promise<GroupResult<ChannelRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.create");
    if (!found.ok) return found;
    if (found.value.group.channels.length >= GROUP_LIMITS.channelsPerGroup) return fail("limit");

    const shape = normalizeShape(found.value.group, extra);
    if (!shape.ok) return shape;

    const channel: ChannelRecord = { id: newId("chn"), name, createdAt: now, ...(extra.type ? { type: extra.type } : {}), ...(extra.stage ? { stage: extra.stage } : {}), ...shape.value };
    found.value.group.channels.push(channel);
    const detail = extra.type === "stage" ? `${name} (palco)` : extra.type === "text" ? `${name} (texto, ${describeAccess(found.value.group, channel)})` : name;
    pushAudit(data, found.value.group, { at: now, action: "channel.create", actorId, detail: detail.slice(0, 120) });
    return ok(channel);
  });
}

/**
 * Muda a privacidade e o vínculo de um canal de TEXTO (o tipo nunca muda depois de criado). Exige "channels.edit".
 * `linkedChannelId`: um canal de voz/palco para vincular, ou null para desvincular. Vincular torna o canal público (herda do canal de voz).
 * `private` + `allowedRoles`: torna privado (só a equipe e os cargos listados) ou público de novo.
 */
export async function updateChannelAccess(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  patch: { private?: boolean; allowedRoles?: string[]; linkedChannelId?: string | null },
  now: number = Date.now()
): Promise<GroupResult<ChannelRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const { group } = found.value;
    const channel = group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    if (channel.type !== "text") return fail("bad-input");

    const before = describeAccess(group, channel);
    // O que a pessoa pediu, em cima do que o canal já é: pedir vínculo (com canal) tira da privacidade; pedir privacidade desvincula;
    // pedir as duas coisas juntas é erro.
    const settingLink = typeof patch.linkedChannelId === "string";
    if (settingLink && patch.private === true) return fail("bad-input");
    let linked: string | undefined = channel.linkedChannelId;
    let priv = channel.private === true;
    let roles = channel.allowedRoles ?? [];
    if (patch.linkedChannelId !== undefined) linked = patch.linkedChannelId ?? undefined;
    if (patch.private !== undefined) priv = patch.private;
    if (settingLink) priv = false;
    if (patch.private === true) linked = undefined;
    if (patch.allowedRoles !== undefined) roles = patch.allowedRoles;
    if (!priv) roles = [];

    const shape = normalizeShape(group, { type: "text", ...(linked !== undefined ? { linkedChannelId: linked } : {}), private: priv, allowedRoles: roles });
    if (!shape.ok) return shape;

    delete channel.linkedChannelId;
    delete channel.private;
    delete channel.allowedRoles;
    Object.assign(channel, shape.value);
    const after = describeAccess(group, channel);
    if (after !== before || patch.allowedRoles !== undefined) pushAudit(data, group, { at: now, action: "channel.privacy", actorId, detail: `${channel.name}: ${after}`.slice(0, 120) });
    return ok(channel);
  });
}

/** Troca o nome de um canal (o chat e a chamada de voz dele são o mesmo canal). Exige "channels.edit". */
export async function renameChannel(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  name: string,
  now: number = Date.now()
): Promise<GroupResult<ChannelRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const channel = found.value.group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    if (channel.name === name) return ok(channel);

    pushAudit(data, found.value.group, { at: now, action: "channel.rename", actorId, detail: `${channel.name} → ${name}`.slice(0, 120) });
    channel.name = name;
    return ok(channel);
  });
}

/**
 * Define a ordem dos canais da constelação (a ordem do array é a que todo mundo vê). `ids` precisa ser os mesmos canais, sem faltar
 * nem repetir; quem tem "channels.edit" enxerga todos (inclusive os privados), então a ordem completa é sempre conhecida por quem pede.
 */
export async function reorderChannels(
  db: DbStore,
  actorId: string,
  groupId: string,
  ids: string[],
  now: number = Date.now()
): Promise<GroupResult<{ changed: boolean }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const group = found.value.group;
    if (ids.length !== group.channels.length || new Set(ids).size !== ids.length) return fail("bad-input");
    const byId = new Map(group.channels.map((c) => [c.id, c] as const));
    const next: ChannelRecord[] = [];
    for (const id of ids) {
      const channel = byId.get(id);
      if (!channel) return fail("bad-input");
      next.push(channel);
    }
    if (next.every((c, i) => c === group.channels[i])) return ok({ changed: false });

    pushAudit(data, group, { at: now, action: "channel.reorder", actorId, detail: `${next.length} canais` });
    group.channels = next;
    return ok({ changed: true });
  });
}

/** Liga, muda ou tira (null) o limite de pessoas de um canal de VOZ. Quem tem "channels.edit". */
export async function setChannelUserLimit(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  limit: number | null,
  now: number = Date.now()
): Promise<GroupResult<ChannelRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const channel = found.value.group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    if (!canHaveUserLimit(channel)) return fail("bad-input");
    if ((channel.userLimit ?? null) === limit) return ok(channel);

    pushAudit(data, found.value.group, {
      at: now,
      action: "channel.rename",
      actorId,
      detail: (limit === null ? `${channel.name}: limite removido` : `${channel.name}: limite de ${limit} pessoas`).slice(0, 120),
    });
    if (limit === null) delete channel.userLimit;
    else channel.userLimit = limit;
    return ok(channel);
  });
}

/** Tamanho máximo do tópico do chat de um canal. */
export const CHANNEL_TOPIC_MAX = 120;

/** Troca (ou apaga, com null) o tópico do chat de um canal de voz ou de texto. Quem tem "channels.edit"; palco usa o tópico do palco. */
export async function setChannelChatTopic(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  topic: string | null,
  now: number = Date.now()
): Promise<GroupResult<ChannelRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const channel = found.value.group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    if (channel.type === "stage") return fail("bad-input");
    if ((channel.chatTopic ?? null) === topic) return ok(channel);

    pushAudit(data, found.value.group, {
      at: now,
      action: "channel.rename",
      actorId,
      detail: (topic === null ? `${channel.name}: tópico removido` : `${channel.name}: tópico "${topic}"`).slice(0, 120),
    });
    if (topic === null) delete channel.chatTopic;
    else channel.chatTopic = topic;
    return ok(channel);
  });
}

/** Remove um canal. Devolve o nome da sala dele, para o servidor poder desconectar quem estiver dentro. */
export async function deleteChannel(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  now: number = Date.now()
): Promise<GroupResult<{ roomName: string }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.delete");
    if (!found.ok) return found;

    const group = found.value.group;
    const channel = group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    if (group.channels.length <= 1) return fail("last-channel");

    group.channels = group.channels.filter((c) => c.id !== channelId);
    // Os canais de texto vinculados a este canal de voz viram canais de texto comuns (desvinculados).
    for (const other of group.channels) if (other.linkedChannelId === channelId) delete other.linkedChannelId;
    if (group.webhooks) group.webhooks = group.webhooks.filter((w) => w.channelId !== channelId); // os webhooks do canal morrem com ele
    pushAudit(data, group, { at: now, action: "channel.delete", actorId, detail: channel.name });
    return ok({ roomName: channelRoomName(channelId) });
  });
}

/** Apaga o grupo. Devolve as salas dos canais para desconectar quem estiver dentro. */
export async function deleteGroup(
  db: DbStore,
  actorId: string,
  groupId: string
): Promise<GroupResult<{ roomNames: string[]; photoKey: string | null }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "group.delete");
    if (!found.ok) return found;

    const roomNames = found.value.group.channels.map((c) => channelRoomName(c.id));
    const photoKey = iconPhotoKey(found.value.group.icon);
    data.groups = data.groups.filter((g) => g.id !== groupId);
    data.invites = data.invites.filter((i) => i.groupId !== groupId); // convites do grupo apagado morrem junto
    return ok({ roomNames, photoKey });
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
export function moderationTarget(
  groups: GroupRecord[],
  actorId: string,
  groupId: string,
  targetId: string,
  permission: Permission
): GroupResult<GroupRecord> {
  const found = authorizedGroup(groups, actorId, groupId, permission);
  if (!found.ok) return found;
  const { group, role } = found.value;

  const targetRole = standingOf(group, targetId);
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
  targetId: string,
  now: number = Date.now()
): Promise<GroupResult<{ roomNames: string[] }>> {
  return db.update((data) => {
    const found = moderationTarget(data.groups, actorId, groupId, targetId, "members.kick");
    if (!found.ok) return found;

    pushAudit(data, found.value, { at: now, action: "member.kick", actorId, targetId });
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
  newRole: AssignableRole,
  now: number = Date.now()
): Promise<GroupResult<{ role: AssignableRole }>> {
  if (!isAssignableRole(newRole)) return fail("forbidden");
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group, role } = found.value;

    const targetRole = standingOf(group, targetId);
    if (!targetRole) return fail("not-found");
    if (targetId === actorId) return fail("self");
    if (!outranks(role, targetRole)) return fail("hierarchy");
    if (newRole === "moderator" && isGuestId(targetId)) return fail("guest");

    const wasModerator = targetRole.role === "moderator";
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
    if (wasModerator !== (newRole === "moderator")) pushAudit(data, group, { at: now, action: "role.set", actorId, targetId, detail: newRole });
    return ok({ role: newRole });
  });
}

/** Registra, depois de dar certo, que alguém foi mutado para todos numa chamada. */
export async function recordCallMute(db: DbStore, actorId: string, groupId: string, targetId: string, now: number = Date.now()): Promise<void> {
  await db.update((data) => {
    const group = data.groups.find((g) => g.id === groupId);
    if (group) pushAudit(data, group, { at: now, action: "call.mute", actorId, targetId });
  });
}

/** Registra, depois de dar certo, que alguém foi tirado de uma chamada (a ação em si não muda dado nenhum). */
export async function recordCallDisconnect(db: DbStore, actorId: string, groupId: string, targetId: string, now: number = Date.now()): Promise<void> {
  await db.update((data) => {
    const group = data.groups.find((g) => g.id === groupId);
    if (group) pushAudit(data, group, { at: now, action: "call.disconnect", actorId, targetId });
  });
}

/** Registra que um Comandante/Oficial apagou a mensagem de outra pessoa num canal do grupo. */
export async function recordMessageRemoval(db: DbStore, actorId: string, channelId: string, authorId: string, now: number = Date.now()): Promise<void> {
  const found = findChannelForMember(db, actorId, channelId);
  if (!found) return;
  await db.update((data) => {
    const group = data.groups.find((g) => g.id === found.group.id);
    if (group) pushAudit(data, group, { at: now, action: "message.remove", actorId, targetId: authorId, detail: found.channel.name });
  });
}

/**
 * BANIR DA CONSTELAÇÃO: o mesmo que expulsar (perde acesso e cargo) e, além disso, não entra por convite enquanto
 * estiver banido. Só contas (o id de convidado é temporário e mudaria na próxima entrada). Mesma regra de nível da expulsão.
 */
export async function banMember(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string,
  now: number = Date.now()
): Promise<GroupResult<{ roomNames: string[] }>> {
  return db.update((data) => {
    const found = moderationTarget(data.groups, actorId, groupId, targetId, "members.ban");
    if (!found.ok) return found;
    const group = found.value;
    if (isGuestId(targetId)) return fail("guest");
    if ((group.bans ?? []).length >= GROUP_LIMITS.bansPerGroup) return fail("limit");

    pushAudit(data, group, { at: now, action: "member.ban", actorId, targetId });
    removeMember(group, targetId);
    group.bans = [...(group.bans ?? []).filter((b) => b.userId !== targetId), { userId: targetId, bannedBy: actorId, bannedAt: now }];
    return ok({ roomNames: group.channels.map((c) => channelRoomName(c.id)) });
  });
}

/**
 * Quem pode desfazer um banimento: o Comandante (qualquer um), quem baniu, ou quem tem nível maior que o de quem baniu
 * (se esse já saiu do grupo ou foi rebaixado, conta como nível menor). Um Oficial não desbane o que outro Oficial baniu.
 */
export function canUnban(group: GroupRecord, actorId: string, ban: BanRecord): boolean {
  const actorRole = standingOf(group, actorId);
  if (actorRole?.role === "owner") return true;
  if (ban.bannedBy === actorId) return actorRole !== null;
  return outranks(actorRole, standingOf(group, ban.bannedBy));
}

export interface BanView {
  userId: string;
  name: string;
  bannedAt: number;
  bannedByName: string;
  /** Quem pediu pode desbanir (regra de nível). */
  canUnban: boolean;
}

/** Os banidos da constelação (do mais recente), para quem tem a permissão de banir. */
export function listBans(db: DbStore, actorId: string, groupId: string): GroupResult<BanView[]> {
  const found = authorizedGroup(db.get().groups, actorId, groupId, "members.ban");
  if (!found.ok) return found;
  const { group } = found.value;
  const data = db.get();
  return ok(
    [...(group.bans ?? [])]
      .sort((a, b) => b.bannedAt - a.bannedAt)
      .map((b) => ({
        userId: b.userId,
        name: displayNameOf(data, b.userId),
        bannedAt: b.bannedAt,
        bannedByName: displayNameOf(data, b.bannedBy),
        canUnban: canUnban(group, actorId, b),
      }))
  );
}

/** Desfaz um banimento (a pessoa não volta sozinha: precisa de um convite válido). */
export async function unbanMember(db: DbStore, actorId: string, groupId: string, targetId: string, now: number = Date.now()): Promise<GroupResult<true>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "members.ban");
    if (!found.ok) return found;
    const { group } = found.value;
    const ban = (group.bans ?? []).find((b) => b.userId === targetId);
    if (!ban) return fail("not-found");
    if (!canUnban(group, actorId, ban)) return fail("hierarchy");

    group.bans = (group.bans ?? []).filter((b) => b.userId !== targetId);
    pushAudit(data, group, { at: now, action: "member.unban", actorId, targetId });
    return ok(true as const);
  });
}

/**
 * TRANSFERIR O COMANDO: só o Comandante, para uma conta que já é membro (nunca convidado, nunca si mesmo, nunca quem
 * já comanda o máximo de constelações), e só com o nome do grupo digitado exatamente como está. Tudo numa gravação: o novo
 * Comandante deixa a lista de Oficiais e o antigo passa a Oficial (ou a Tripulante, se o teto de Oficiais já estiver cheio).
 */
export async function transferOwnership(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string,
  confirmName: unknown,
  now: number = Date.now()
): Promise<GroupResult<{ formerOwnerRole: "moderator" | "member" }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "owner.transfer");
    if (!found.ok) return found;
    const { group } = found.value;

    if (!roleOf(group, targetId)) return fail("not-found");
    if (targetId === actorId) return fail("self");
    if (isGuestId(targetId)) return fail("guest");
    if (typeof confirmName !== "string" || confirmName.trim() !== group.name) return fail("bad-confirm");
    if (data.groups.filter((g) => g.ownerId === targetId).length >= GROUP_LIMITS.groupsPerOwner) return fail("target-limit");

    const moderators = [...new Set(group.moderatorIds ?? [])].filter((id) => id !== targetId && id !== actorId && roleOf(group, id) === "moderator");
    const formerOwnerRole = moderators.length < MAX_MODERATORS ? ("moderator" as const) : ("member" as const);
    if (formerOwnerRole === "moderator") moderators.push(actorId);

    pushAudit(data, group, { at: now, action: "owner.transfer", actorId, targetId, detail: formerOwnerRole });
    group.ownerId = targetId;
    group.moderatorIds = moderators;
    return ok({ formerOwnerRole });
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

  // Só mexe no arquivo se houver mesmo algo a remover (membros ou respostas do Acolhimento de convidados que já foram embora).
  if (!db.get().groups.some((g) => g.memberIds.some(isStale) || Object.keys(g.welcomeAnswers ?? {}).some(isStale))) return 0;

  return db.update((data) => {
    let removed = 0;
    for (const group of data.groups) {
      const before = group.memberIds.length;
      for (const id of group.memberIds.filter(isStale)) removeMember(group, id);
      removed += before - group.memberIds.length;
      for (const id of Object.keys(group.welcomeAnswers ?? {}).filter(isStale)) delete group.welcomeAnswers?.[id];
    }
    return removed;
  });
}
