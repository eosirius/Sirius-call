// Cargos personalizados de uma constelação (nome, cor, emoji, permissões, ordem e quem os tem).
// Só o Comandante ("roles.manage") cria, edita, apaga, reordena e dá cargos. Cada gravação confere tudo dentro de `db.update`
// e escreve no registro na MESMA transação. A conta de permissões em si mora em groups/roles.ts.

import type { DbStore } from "../storage/database.js";
import type { GroupRecord, RoleRecord } from "../storage/types.js";
import { isGuestId, newId } from "../auth/sessions.js";
import { parseReactionEmoji } from "../chat/social.js";
import { sanitizeLabel } from "../lib/validate.js";
import { pushAudit } from "./audit.js";
import { authorizedGroup } from "./groups.js";
import { fail, ok, type GroupResult } from "./result.js";
import { ASSIGNABLE_PERMISSIONS, isAssignablePermission, MAX_CUSTOM_ROLES, type Permission } from "./roles.js";

/** As cores que um cargo pode ter (ids). O app mostra cada uma na cor do tema; nada de cor livre vinda do navegador. */
export const ROLE_COLORS = ["slate", "red", "orange", "amber", "lime", "green", "teal", "cyan", "blue", "indigo", "violet", "fuchsia", "pink", "rose"] as const;
export type RoleColor = (typeof ROLE_COLORS)[number];

export function isRoleColor(value: unknown): value is RoleColor {
  return typeof value === "string" && (ROLE_COLORS as readonly string[]).includes(value);
}

/** Nomes que seriam confundidos com as menções especiais (@todos). */
const RESERVED_NAMES = new Set(["todos", "everyone", "here", "aqui"]);

export const ROLE_NAME_MAX = 24;

/** Os campos de um cargo que o Comandante manda. Tudo opcional na edição; na criação só o nome é obrigatório. */
export interface RoleInput {
  name?: string;
  color?: RoleColor | null;
  icon?: string | null;
  hoist?: boolean;
  mentionable?: boolean;
  permissions?: Permission[];
}

/**
 * Valida o corpo de um pedido de cargo. Devolve a mensagem do problema (400) ou o que vale.
 * `permissions`: só as que o Comandante pode delegar; repetidas são juntadas; qualquer outra recusa o pedido todo.
 */
export function parseRoleInput(body: unknown, { create }: { create: boolean }): RoleInput | string {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return "Pedido inválido.";
  const raw = body as Record<string, unknown>;
  const out: RoleInput = {};

  if (raw.name !== undefined || create) {
    const name = sanitizeLabel(raw.name);
    if (!name || name.length > ROLE_NAME_MAX) return `Dê um nome ao cargo (até ${ROLE_NAME_MAX} letras).`;
    if (name.includes("@")) return "O nome do cargo não pode ter @.";
    if (RESERVED_NAMES.has(name.toLowerCase())) return `"${name}" é um nome reservado das menções. Escolha outro.`;
    out.name = name;
  }
  if (raw.color !== undefined) {
    if (raw.color !== null && !isRoleColor(raw.color)) return "Cor inválida.";
    out.color = raw.color;
  }
  if (raw.icon !== undefined) {
    if (raw.icon !== null && parseReactionEmoji(raw.icon) === null) return "O ícone do cargo precisa ser um emoji.";
    out.icon = raw.icon as string | null;
  }
  for (const key of ["hoist", "mentionable"] as const) {
    if (raw[key] !== undefined) {
      if (typeof raw[key] !== "boolean") return "Pedido inválido.";
      out[key] = raw[key] as boolean;
    }
  }
  if (raw.permissions !== undefined) {
    const parsed = parsePermissionList(raw.permissions);
    if (typeof parsed === "string") return parsed;
    out.permissions = parsed;
  }
  return out;
}

/** Uma lista de permissões delegáveis, sem repetidas e na ordem fixa. Devolve a mensagem do problema se algo não vale. */
export function parsePermissionList(value: unknown): Permission[] | string {
  if (!Array.isArray(value) || value.length > 64) return "Lista de permissões inválida.";
  const set = new Set<Permission>();
  for (const item of value) {
    if (!isAssignablePermission(item)) return "Uma das permissões não pode ser dada a um cargo.";
    set.add(item);
  }
  return ASSIGNABLE_PERMISSIONS.filter((p) => set.has(p));
}

const sameName = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;

/** A visão de um cargo que vai para o app. */
export type RoleView = Omit<RoleRecord, "createdAt" | "permissions"> & { permissions: Permission[] };

export function roleViews(group: GroupRecord): RoleView[] {
  return (group.roles ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    color: r.color,
    icon: r.icon,
    hoist: r.hoist,
    mentionable: r.mentionable,
    permissions: ASSIGNABLE_PERMISSIONS.filter((p) => r.permissions.includes(p)),
  }));
}

/** Cria um cargo no FIM da lista (o mais baixo). Máximo MAX_CUSTOM_ROLES; nome único na constelação. */
export async function createRole(db: DbStore, actorId: string, groupId: string, input: RoleInput, now: number = Date.now()): Promise<GroupResult<RoleView>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group } = found.value;
    const roles = group.roles ?? [];
    if (roles.length >= MAX_CUSTOM_ROLES) return fail("limit");
    if (roles.some((r) => sameName(r.name, input.name ?? ""))) return fail("duplicate");

    const role: RoleRecord = {
      id: newId("rol"),
      name: input.name ?? "novo cargo",
      color: input.color ?? null,
      icon: input.icon ?? null,
      hoist: input.hoist ?? false,
      mentionable: input.mentionable ?? false,
      permissions: input.permissions ?? [],
      createdAt: now,
    };
    group.roles = [...roles, role];
    pushAudit(data, group, { at: now, action: "role.create", actorId, detail: role.name });
    return ok(roleViews({ ...group, roles: [role] })[0]);
  });
}

/** Edita só os campos mandados. O nome novo não pode repetir o de outro cargo. */
export async function updateRole(db: DbStore, actorId: string, groupId: string, roleId: string, input: RoleInput, now: number = Date.now()): Promise<GroupResult<RoleView>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group } = found.value;
    const role = group.roles?.find((r) => r.id === roleId);
    if (!role) return fail("not-found");
    if (input.name !== undefined && group.roles?.some((r) => r.id !== roleId && sameName(r.name, input.name as string))) return fail("duplicate");

    const changed: string[] = [];
    if (input.name !== undefined && input.name !== role.name) {
      changed.push(`nome (${role.name} → ${input.name})`);
      role.name = input.name;
    }
    if (input.color !== undefined && input.color !== role.color) {
      role.color = input.color;
      changed.push("cor");
    }
    if (input.icon !== undefined && input.icon !== role.icon) {
      role.icon = input.icon;
      changed.push("ícone");
    }
    if (input.hoist !== undefined && input.hoist !== role.hoist) {
      role.hoist = input.hoist;
      changed.push("exibição separada");
    }
    if (input.mentionable !== undefined && input.mentionable !== role.mentionable) {
      role.mentionable = input.mentionable;
      changed.push("menção");
    }
    if (input.permissions !== undefined && input.permissions.join() !== role.permissions.join()) {
      role.permissions = input.permissions;
      changed.push("permissões");
    }
    if (changed.length > 0) pushAudit(data, group, { at: now, action: "role.edit", actorId, detail: `${role.name}: ${changed.join(", ")}`.slice(0, 120) });
    return ok(roleViews({ ...group, roles: [role] })[0]);
  });
}

/** Apaga o cargo e o tira de quem o tinha. */
export async function deleteRole(db: DbStore, actorId: string, groupId: string, roleId: string, now: number = Date.now()): Promise<GroupResult<true>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group } = found.value;
    const role = group.roles?.find((r) => r.id === roleId);
    if (!role) return fail("not-found");

    group.roles = (group.roles ?? []).filter((r) => r.id !== roleId);
    for (const [id, list] of Object.entries(group.roleAssignments ?? {})) {
      const rest = list.filter((r) => r !== roleId);
      if (rest.length === 0) delete group.roleAssignments![id];
      else group.roleAssignments![id] = rest;
    }
    // Canais de texto privados que liberavam este cargo deixam de listá-lo (sem cargo nenhum, só a equipe enxerga).
    for (const channel of group.channels) {
      if (!channel.allowedRoles?.includes(roleId)) continue;
      channel.allowedRoles = channel.allowedRoles.filter((r) => r !== roleId);
    }
    pushAudit(data, group, { at: now, action: "role.delete", actorId, detail: role.name });
    return ok(true as const);
  });
}

/** Nova ordem dos cargos (do mais alto ao mais baixo). Precisa trazer exatamente os mesmos ids, sem faltar nem repetir. */
export async function reorderRoles(db: DbStore, actorId: string, groupId: string, ids: unknown, now: number = Date.now()): Promise<GroupResult<RoleView[]>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group } = found.value;
    const current = group.roles ?? [];
    if (!Array.isArray(ids) || ids.length !== current.length || new Set(ids).size !== ids.length) return fail("bad-input");
    const byId = new Map(current.map((r) => [r.id, r]));
    const next: RoleRecord[] = [];
    for (const id of ids) {
      const role = typeof id === "string" ? byId.get(id) : undefined;
      if (!role) return fail("bad-input");
      next.push(role);
    }
    if (next.every((r, i) => r === current[i])) return ok(roleViews(group));
    group.roles = next;
    pushAudit(data, group, { at: now, action: "role.edit", actorId, detail: "ordem dos cargos" });
    return ok(roleViews(group));
  });
}

/** O que TODOS podem nesta constelação. Só o Comandante. */
export async function setEveryonePermissions(db: DbStore, actorId: string, groupId: string, permissions: Permission[], now: number = Date.now()): Promise<GroupResult<Permission[]>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group } = found.value;
    const before = (group.everyonePermissions ?? []).join();
    group.everyonePermissions = permissions;
    group.everyoneRev = 2;
    if (before !== permissions.join()) pushAudit(data, group, { at: now, action: "role.edit", actorId, detail: "permissões de todos" });
    return ok(permissions);
  });
}

/**
 * Define os cargos personalizados de uma pessoa (a lista toda). Só contas membros; o Comandante também pode ter cargos (de enfeite).
 * Ids que não existem recusam o pedido. Devolve a lista final.
 */
export async function setMemberCustomRoles(
  db: DbStore,
  actorId: string,
  groupId: string,
  targetId: string,
  roleIds: unknown,
  now: number = Date.now()
): Promise<GroupResult<string[]>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "roles.manage");
    if (!found.ok) return found;
    const { group } = found.value;
    if (!group.memberIds.includes(targetId)) return fail("not-found");
    if (isGuestId(targetId)) return fail("guest");
    if (!Array.isArray(roleIds) || roleIds.length > MAX_CUSTOM_ROLES || roleIds.some((r) => typeof r !== "string")) return fail("bad-input");

    const known = group.roles ?? [];
    const wanted = new Set(roleIds as string[]);
    if ([...wanted].some((id) => !known.some((r) => r.id === id))) return fail("not-found");
    const next = known.filter((r) => wanted.has(r.id)).map((r) => r.id); // na ordem da hierarquia
    const before = (group.roleAssignments?.[targetId] ?? []).slice().sort().join();
    if (before === next.slice().sort().join()) return ok(next);

    const assignments = { ...(group.roleAssignments ?? {}) };
    if (next.length === 0) delete assignments[targetId];
    else assignments[targetId] = next;
    group.roleAssignments = assignments;
    const names = next.map((id) => known.find((r) => r.id === id)?.name ?? "").filter(Boolean);
    pushAudit(data, group, { at: now, action: "role.assign", actorId, targetId, detail: (names.join(", ") || "nenhum").slice(0, 120) });
    return ok(next);
  });
}
