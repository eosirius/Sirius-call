// Cargos dentro de uma constelação (grupo) e o que cada um pode fazer.
// É o ÚNICO lugar onde a matriz de permissões e a regra de hierarquia vivem: rotas e regras de negócio perguntam aqui,
// e o cliente só recebe o resultado (a lista de permissões da pessoa), nunca decide sozinho.

import type { GroupRecord } from "../storage/types.js";
import { isGuestId } from "../auth/sessions.js";

/** Do mais alto para o mais baixo. O nome na tela: Comandante, Oficial, Tripulante. */
export type Role = "owner" | "moderator" | "member";

export const ROLES: readonly Role[] = ["owner", "moderator", "member"];

/** Níveis: quem tem nível maior manda em quem tem nível menor. Quem não é do grupo (ex.: já saiu) vale 0. */
const RANK: Record<Role, number> = { owner: 3, moderator: 2, member: 1 };

export type Permission =
  | "channels.create"
  | "channels.delete"
  | "group.delete"
  | "roles.manage"
  | "invites.manage"
  | "members.kick"
  | "calls.disconnect"
  | "messages.moderate"
  | "members.ban"
  | "audit.view"
  | "owner.transfer"
  | "group.edit"
  | "members.manage";

export const PERMISSIONS: readonly Permission[] = [
  "channels.create",
  "channels.delete",
  "group.delete",
  "roles.manage",
  "invites.manage",
  "members.kick",
  "calls.disconnect",
  "messages.moderate",
  "members.ban",
  "audit.view",
  "owner.transfer",
  // Só o Comandante: trocar o nome e a foto da constelação, e ver a tabela detalhada de membros (de onde entraram, convites usados).
  "group.edit",
  "members.manage",
];

const GRANTS: Record<Role, ReadonlySet<Permission>> = {
  owner: new Set(PERMISSIONS),
  moderator: new Set<Permission>(["channels.create", "invites.manage", "members.kick", "calls.disconnect", "messages.moderate", "members.ban", "audit.view"]),
  member: new Set<Permission>(),
};

/** Quantos Oficiais uma constelação pode ter. */
export const MAX_MODERATORS = 5;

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

export function rankOf(role: Role | null): number {
  return role ? RANK[role] : 0;
}

export function can(role: Role | null, permission: Permission): boolean {
  return role !== null && GRANTS[role].has(permission);
}

/** `actor` tem nível estritamente maior que `target`. Igual ou superior nunca basta para moderar. */
export function outranks(actor: Role | null, target: Role | null): boolean {
  return rankOf(actor) > rankOf(target);
}

/** As permissões de uma pessoa, na ordem fixa de PERMISSIONS (é o que o cliente recebe). */
export function permissionsOf(role: Role | null): Permission[] {
  return PERMISSIONS.filter((p) => can(role, p));
}

/** Dono e oficiais do grupo (poucos ids): o cliente usa para saber o nível de quem escreveu uma mensagem. */
export function staffOf(group: GroupRecord): { id: string; role: Role }[] {
  const staff: { id: string; role: Role }[] = [{ id: group.ownerId, role: "owner" }];
  for (const id of new Set(group.moderatorIds ?? [])) {
    if (roleOf(group, id) === "moderator") staff.push({ id, role: "moderator" });
  }
  return staff;
}
