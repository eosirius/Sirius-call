// Cargos de uma constelação, do lado do app. O servidor é quem decide (server/src/groups/roles.ts):
// aqui só ficam os nomes, o nível (para esconder botões que não fariam nada) e atalhos para ler `group.permissions`.
import type { Group, Permission, Role } from "./api";

/** Como cada cargo aparece na tela. */
export const ROLE_LABEL: Record<Role, string> = {
  owner: "Comandante",
  moderator: "Oficial",
  member: "Tripulante",
};

const RANK: Record<Role, number> = { owner: 3, moderator: 2, member: 1 };

export function roleRank(role: Role | null): number {
  return role ? RANK[role] : 0;
}

/** O cargo atual pode fazer isto? (A lista vem pronta do servidor.) */
export function can(group: Group | null | undefined, permission: Permission): boolean {
  return !!group && group.permissions.includes(permission);
}

/** O cargo de alguém que o servidor listou como Comandante ou Oficial; quem não está na lista é Tripulante. */
export function roleOfId(group: Group, subjectId: string): Role {
  return group.staff.find((s) => s.id === subjectId)?.role ?? "member";
}

/** Mostrar o botão "Apagar" numa mensagem de `authorId`: a própria, ou de quem tem nível menor (o servidor confere de novo). */
export function canModerateMessage(group: Group, selfId: string, authorId: string): boolean {
  if (!can(group, "messages.moderate") || authorId === selfId) return false;
  return roleRank(group.role) > roleRank(roleOfId(group, authorId));
}
