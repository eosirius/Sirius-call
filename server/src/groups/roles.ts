// Cargos dentro de uma constelação (grupo) e o que cada um pode fazer.
// É o ÚNICO lugar onde a matriz de permissões e a regra de hierarquia vivem: rotas e regras de negócio perguntam aqui,
// e o cliente só recebe o resultado (a lista de permissões da pessoa), nunca decide sozinho.
//
// Três níveis fixos (Comandante, Oficial, Tripulante) + cargos personalizados que o Comandante cria (GroupRecord.roles).
// O que uma pessoa pode = o que o nível dela dá + o que TODOS podem (everyonePermissions) + o que cada cargo personalizado dela soma.
// A hierarquia: Comandante > Oficial > cargos personalizados (na ordem da lista) > Tripulante sem cargo.

import type { GroupRecord, RoleRecord } from "../storage/types.js";
import { isGuestId } from "../auth/sessions.js";

/** Do mais alto para o mais baixo. O nome na tela: Comandante, Oficial, Tripulante. */
export type Role = "owner" | "moderator" | "member";

export const ROLES: readonly Role[] = ["owner", "moderator", "member"];

export type Permission =
  | "channels.create"
  | "channels.edit"
  | "channels.delete"
  | "group.delete"
  | "roles.manage"
  | "invites.manage"
  | "members.kick"
  | "members.timeout"
  | "calls.disconnect"
  | "messages.moderate"
  | "members.ban"
  | "audit.view"
  | "owner.transfer"
  | "group.edit"
  | "members.manage"
  | "chat.send"
  | "chat.attach"
  | "chat.react"
  | "chat.mention-all"
  | "call.connect"
  | "call.speak"
  | "call.video"
  | "stage.moderate"
  | "stage.speak"
  | "stage.request";

export const PERMISSIONS: readonly Permission[] = [
  "channels.create",
  "channels.edit",
  "channels.delete",
  "group.delete",
  "roles.manage",
  "invites.manage",
  "members.kick",
  "members.timeout",
  "calls.disconnect",
  "messages.moderate",
  "members.ban",
  "audit.view",
  "owner.transfer",
  // Só o Comandante: trocar o nome e a foto da constelação, e ver a tabela detalhada de membros (de onde entraram, convites usados).
  "group.edit",
  "members.manage",
  // Chat: escrever, mandar foto/vídeo/figurinha, reagir, e mencionar todo mundo (@todos e cargos que não são "mencionáveis").
  "chat.send",
  "chat.attach",
  "chat.react",
  "chat.mention-all",
  // Chamada: entrar no canal de voz, falar (microfone) e usar câmera e compartilhar tela.
  "call.connect",
  "call.speak",
  "call.video",
  // Canais de palco: gerir o palco (convidar, remover, fechar, editar o tópico), entrar já falando e levantar a mão.
  "stage.moderate",
  "stage.speak",
  "stage.request",
];

/** O que todo membro pode por padrão (o Comandante pode tirar alguns em "Permissões de todos"). */
export const MEMBER_DEFAULT: readonly Permission[] = ["chat.send", "chat.attach", "chat.react", "call.connect", "call.speak", "call.video", "stage.request"];

/** O que o Comandante pode dar a um cargo personalizado (ou ligar para todos). Fora daqui: só o Comandante, sempre. */
export const ASSIGNABLE_PERMISSIONS: readonly Permission[] = [
  "channels.create",
  "channels.edit",
  "channels.delete",
  "invites.manage",
  "members.kick",
  "members.timeout",
  "calls.disconnect",
  "messages.moderate",
  "members.ban",
  "audit.view",
  "chat.send",
  "chat.attach",
  "chat.react",
  "chat.mention-all",
  "call.connect",
  "call.speak",
  "call.video",
  "stage.moderate",
  "stage.speak",
  "stage.request",
];

export function isAssignablePermission(value: unknown): value is Permission {
  return typeof value === "string" && (ASSIGNABLE_PERMISSIONS as readonly string[]).includes(value);
}

/** O Oficial: gestão do dia a dia + tudo de chat e chamada, sempre (a equipe não fica sem voz se o Comandante limitar os demais). */
const MODERATOR_GRANTS: ReadonlySet<Permission> = new Set<Permission>([
  "channels.create",
  "invites.manage",
  "members.kick",
  "members.timeout",
  "calls.disconnect",
  "messages.moderate",
  "members.ban",
  "audit.view",
  ...MEMBER_DEFAULT,
  "chat.mention-all",
  "stage.moderate",
  "stage.speak",
]);

/** Quantos Oficiais uma constelação pode ter. */
export const MAX_MODERATORS = 5;
/** Quantos cargos personalizados uma constelação pode ter. */
export const MAX_CUSTOM_ROLES = 20;

/** Os cargos que o Comandante pode dar (o de Comandante não se transfere nesta etapa). */
export type AssignableRole = "moderator" | "member";

export function isAssignableRole(value: unknown): value is AssignableRole {
  return value === "moderator" || value === "member";
}

/**
 * O cargo de uma pessoa no grupo, ou null se ela não é do grupo.
 * Defensivo: um id na lista de oficiais que não é membro, é convidado ou é o dono conta só pelo que realmente é.
 */
export function roleOf(group: GroupRecord, subjectId: string): Role | null {
  if (!group.memberIds.includes(subjectId)) return null;
  if (group.ownerId === subjectId) return "owner";
  if (!isGuestId(subjectId) && group.moderatorIds?.includes(subjectId)) return "moderator";
  return "member";
}

/** O que todos os membros podem neste grupo agora (a configuração do Comandante, ou o padrão). */
export function everyoneOf(group: GroupRecord): Permission[] {
  const saved = group.everyonePermissions;
  if (!saved) return [...MEMBER_DEFAULT];
  // Lista salva antes dos canais de palco: "stage.request" não existia nela, então continua valendo (o Comandante pode desligar depois).
  const legacy = (group.everyoneRev ?? 1) < 2;
  return ASSIGNABLE_PERMISSIONS.filter((p) => saved.includes(p) || (legacy && p === "stage.request"));
}

/** Os cargos personalizados que a pessoa tem de verdade (cargo apagado, convidado e quem saiu não contam), do mais alto ao mais baixo. */
export function customRolesOf(group: GroupRecord, subjectId: string): RoleRecord[] {
  if (isGuestId(subjectId) || !group.memberIds.includes(subjectId)) return [];
  const mine = group.roleAssignments?.[subjectId];
  if (!mine || mine.length === 0) return [];
  return (group.roles ?? []).filter((r) => mine.includes(r.id));
}

const OWNER_RANK = 10_000;
const MODERATOR_RANK = 5_000;
const CUSTOM_RANK_BASE = 1_000;
const MEMBER_RANK = 1;

/** A posição de uma pessoa: nível, permissões de verdade e cargos personalizados. */
export interface Standing {
  role: Role;
  /** Quem tem rank maior manda em quem tem rank menor. Igual nunca basta. */
  rank: number;
  permissions: ReadonlySet<Permission>;
  /** Ids dos cargos personalizados da pessoa, do mais alto ao mais baixo. */
  roleIds: string[];
}

/** Tudo o que a pessoa pode e o nível dela, ou null se ela não é do grupo. */
export function standingOf(group: GroupRecord, subjectId: string): Standing | null {
  const role = roleOf(group, subjectId);
  if (!role) return null;
  const custom = customRolesOf(group, subjectId);
  const roleIds = custom.map((r) => r.id);
  if (role === "owner") return { role, rank: OWNER_RANK, permissions: new Set(PERMISSIONS), roleIds };

  const permissions = new Set<Permission>(role === "moderator" ? MODERATOR_GRANTS : everyoneOf(group));
  for (const r of custom) for (const p of r.permissions) if (isAssignablePermission(p)) permissions.add(p);

  const all = group.roles ?? [];
  const topIndex = custom.length > 0 ? all.findIndex((r) => r.id === custom[0].id) : -1;
  const rank = role === "moderator" ? MODERATOR_RANK : topIndex >= 0 ? CUSTOM_RANK_BASE + (all.length - topIndex) : MEMBER_RANK;
  return { role, rank, permissions, roleIds };
}

export function rankOf(standing: Standing | null): number {
  return standing ? standing.rank : 0;
}

export function can(standing: Standing | null, permission: Permission): boolean {
  return standing !== null && standing.permissions.has(permission);
}

/** `actor` tem nível estritamente maior que `target`. Igual ou superior nunca basta para moderar. */
export function outranks(actor: Standing | null, target: Standing | null): boolean {
  return rankOf(actor) > rankOf(target);
}

/** As permissões de uma pessoa, na ordem fixa de PERMISSIONS (é o que o cliente recebe). */
export function permissionsOf(standing: Standing | null): Permission[] {
  return PERMISSIONS.filter((p) => can(standing, p));
}

/** Dono e oficiais do grupo (poucos ids): o cliente usa para saber o nível de quem escreveu uma mensagem. */
export function staffOf(group: GroupRecord): { id: string; role: Role }[] {
  const staff: { id: string; role: Role }[] = [{ id: group.ownerId, role: "owner" }];
  for (const id of new Set(group.moderatorIds ?? [])) {
    if (roleOf(group, id) === "moderator") staff.push({ id, role: "moderator" });
  }
  return staff;
}
