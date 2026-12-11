import { createGroup, updateGroup, uploadGroupIcon, type Group } from "../api";
import type { UniverseId } from "./universe";

/**
 * O que a pessoa escolheu para a foto da constelação, antes de salvar:
 * - keep: não mexer (só na edição; é a foto que já está);
 * - none: sem foto (volta à figura de constelação);
 * - gallery: uma ilustração da galeria do universo;
 * - file: uma foto do computador, já recortada e reduzida (`blob`), com um endereço temporário para a prévia.
 */
export type IconChoice =
  | { kind: "keep" }
  | { kind: "none" }
  | { kind: "gallery"; id: UniverseId }
  | { kind: "file"; blob: Blob; previewUrl: string };

/** Cria a constelação com a foto escolhida. Se só a foto falhar, a constelação já existe: o erro diz isso e `group` vem junto. */
export class IconUploadError extends Error {
  readonly group: Group;
  constructor(group: Group, cause: unknown) {
    const reason = cause instanceof Error ? cause.message : "erro desconhecido";
    super(`A constelação foi criada, mas a foto não foi enviada (${reason}). Você pode trocá-la depois em "Editar constelação".`);
    this.group = group;
  }
}

export async function createGroupWithIcon(name: string, choice: IconChoice): Promise<Group> {
  const group = await createGroup(name, choice.kind === "gallery" ? `g:${choice.id}` : null);
  if (choice.kind !== "file") return group;
  try {
    return await uploadGroupIcon(group.id, choice.blob);
  } catch (err) {
    throw new IconUploadError(group, err);
  }
}

/** Salva nome e foto de uma constelação que já existe. Só manda o que mudou. */
export async function saveGroupEdit(group: Group, name: string, choice: IconChoice): Promise<void> {
  const edit: { name?: string; icon?: string | null } = {};
  if (name !== group.name) edit.name = name;
  if (choice.kind === "gallery") edit.icon = `g:${choice.id}`;
  if (choice.kind === "none") edit.icon = null;
  if (edit.name !== undefined || edit.icon !== undefined) await updateGroup(group.id, edit);
  if (choice.kind === "file") await uploadGroupIcon(group.id, choice.blob);
}
