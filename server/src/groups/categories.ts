// Categorias de canais: pastas com nome que agrupam canais na barra lateral (e que cada pessoa pode recolher no próprio aparelho).
// Só organização: a categoria não dá nem tira acesso (a privacidade continua por canal, em channelAccess.ts).
// Quem mexe: "channels.edit" (Comandante e cargos com ela). Tudo opcional no grupo, sem migração.
import type { DbStore } from "../storage/database.js";
import type { CategoryRecord } from "../storage/types.js";
import { newId } from "../auth/sessions.js";
import { pushAudit } from "./audit.js";
import { authorizedGroup } from "./groups.js";
import { fail, ok, type GroupResult } from "./result.js";

export const CATEGORY_LIMITS = { perGroup: 10, nameMax: 32 } as const;

/** Nome da categoria: 1 a 32 caracteres, sem quebras; null se não vale. */
export function parseCategoryName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  // eslint-disable-next-line no-control-regex
  if (name.length === 0 || [...name].length > CATEGORY_LIMITS.nameMax || /[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

const same = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }) === 0;

export async function createCategory(db: DbStore, actorId: string, groupId: string, name: string, now: number = Date.now()): Promise<GroupResult<CategoryRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const group = found.value.group;
    const list = group.categories ?? [];
    if (list.length >= CATEGORY_LIMITS.perGroup) return fail("limit");
    if (list.some((c) => same(c.name, name))) return fail("duplicate");
    const category: CategoryRecord = { id: newId("cat"), name };
    pushAudit(data, group, { at: now, action: "category.edit", actorId, detail: `criou "${name}"` });
    group.categories = [...list, category];
    return ok(category);
  });
}

export async function renameCategory(db: DbStore, actorId: string, groupId: string, categoryId: string, name: string, now: number = Date.now()): Promise<GroupResult<CategoryRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const group = found.value.group;
    const category = group.categories?.find((c) => c.id === categoryId);
    if (!category) return fail("not-found");
    if (category.name === name) return ok(category);
    if (group.categories?.some((c) => c.id !== categoryId && same(c.name, name))) return fail("duplicate");
    pushAudit(data, group, { at: now, action: "category.edit", actorId, detail: `"${category.name}" virou "${name}"` });
    category.name = name;
    return ok(category);
  });
}

/** Apaga a categoria; os canais dela continuam existindo, só ficam sem categoria. */
export async function deleteCategory(db: DbStore, actorId: string, groupId: string, categoryId: string, now: number = Date.now()): Promise<GroupResult<{ freed: number }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const group = found.value.group;
    const category = group.categories?.find((c) => c.id === categoryId);
    if (!category) return fail("not-found");
    let freed = 0;
    for (const channel of group.channels) {
      if (channel.categoryId === categoryId) {
        delete channel.categoryId;
        freed++;
      }
    }
    pushAudit(data, group, { at: now, action: "category.edit", actorId, detail: `apagou "${category.name}"` });
    const rest = (group.categories ?? []).filter((c) => c.id !== categoryId);
    if (rest.length > 0) group.categories = rest;
    else delete group.categories;
    return ok({ freed });
  });
}

/** Põe o canal numa categoria (ou tira, com null). */
export async function setChannelCategory(
  db: DbStore,
  actorId: string,
  groupId: string,
  channelId: string,
  categoryId: string | null,
  now: number = Date.now()
): Promise<GroupResult<{ changed: boolean }>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "channels.edit");
    if (!found.ok) return found;
    const group = found.value.group;
    const channel = group.channels.find((c) => c.id === channelId);
    if (!channel) return fail("not-found");
    const category = categoryId === null ? null : (group.categories?.find((c) => c.id === categoryId) ?? null);
    if (categoryId !== null && !category) return fail("not-found");
    if ((channel.categoryId ?? null) === categoryId) return ok({ changed: false });
    pushAudit(data, group, {
      at: now,
      action: "category.edit",
      actorId,
      detail: (category ? `${channel.name} foi para "${category.name}"` : `${channel.name} saiu da categoria`).slice(0, 120),
    });
    if (category) channel.categoryId = category.id;
    else delete channel.categoryId;
    return ok({ changed: true });
  });
}
