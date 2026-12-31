// Canais de texto e privacidade por canal (ÚNICO lugar das regras; groups.ts, chat.ts, view.ts e search.ts só chamam daqui).
//
// - Voz e palco: sempre públicos. O chat embutido deles também (é o chat da chamada).
// - Texto: público (todos os membros) ou privado. Privado = enxerga quem é Comandante, Oficial, quem pode gerir canais
//   ("channels.edit") ou quem tem algum cargo de `allowedRoles`. Texto VINCULADO a um canal de voz herda a privacidade
//   dele, que é sempre pública, então nunca é privado.
// - Quem não enxerga o canal não o vê na lista, não lê, não escreve, não recebe avisos em tempo real nem push e não o acha na
//   busca: para ele o canal "não existe" (`findChannelForMember` devolve null).
// - Não criamos permissões globais novas (as quatro do pedido original viram a visão abaixo): ver = view, entrar/ler = join,
//   escrever = send (view + "chat.send"), gerir = manage ("channels.edit").

import type { ChannelRecord, GroupRecord } from "../storage/types.js";
import { can, standingOf } from "./roles.js";
import { fail, ok, type GroupResult } from "./result.js";

export const CHANNEL_ACCESS_LIMITS = { allowedRoles: 20 } as const;

export type ChannelKind = "voice" | "stage" | "text";

export function channelKindOf(channel: Pick<ChannelRecord, "type">): ChannelKind {
  return channel.type === "text" ? "text" : channel.type === "stage" ? "stage" : "voice";
}

export function isTextChannel(channel: Pick<ChannelRecord, "type">): boolean {
  return channel.type === "text";
}

/** Canal de texto privado (vinculado nunca é). */
export function isPrivateChannel(channel: ChannelRecord): boolean {
  return channel.type === "text" && channel.private === true && !channel.linkedChannelId;
}

export interface ChannelAccessFlags {
  view: boolean;
  join: boolean;
  send: boolean;
  manage: boolean;
}

/** O que `subjectId` pode neste canal. Quem não é membro do grupo não pode nada. */
export function channelAccessOf(group: GroupRecord, channel: ChannelRecord, subjectId: string): ChannelAccessFlags {
  const standing = standingOf(group, subjectId);
  if (!standing) return { view: false, join: false, send: false, manage: false };
  const staff = standing.role === "owner" || standing.role === "moderator" || can(standing, "channels.edit");
  let view = true;
  if (isPrivateChannel(channel)) {
    const allowed = channel.allowedRoles ?? [];
    view = staff || standing.roleIds.some((id) => allowed.includes(id));
  }
  return { view, join: view, send: view && can(standing, "chat.send"), manage: can(standing, "channels.edit") };
}

export function canViewChannel(group: GroupRecord, channel: ChannelRecord, subjectId: string): boolean {
  if (!isPrivateChannel(channel)) return group.memberIds.includes(subjectId);
  return channelAccessOf(group, channel, subjectId).view;
}

/** Os canais que `subjectId` enxerga, na ordem do grupo. */
export function visibleChannels(group: GroupRecord, subjectId: string): ChannelRecord[] {
  return group.channels.filter((c) => canViewChannel(group, c, subjectId));
}

/** Quem recebe os avisos em tempo real do canal: todos os membros (canal público) ou só quem enxerga (privado). */
export function viewerIds(group: GroupRecord, channel: ChannelRecord): string[] {
  if (!isPrivateChannel(channel)) return group.memberIds;
  return group.memberIds.filter((id) => channelAccessOf(group, channel, id).view);
}

export interface ChannelShape {
  type?: "stage" | "text";
  linkedChannelId?: string;
  private?: boolean;
  allowedRoles?: string[];
}

/**
 * Confere e normaliza o "formato" de um canal (vínculo, privacidade e cargos) contra o grupo. Só canal de texto tem esses campos;
 * vínculo só com canal de voz ou de palco do mesmo grupo (e nunca junto de privacidade); cargos só existentes, sem repetir.
 */
export function normalizeShape(group: GroupRecord, shape: ChannelShape): GroupResult<{ linkedChannelId?: string; private?: boolean; allowedRoles?: string[] }> {
  if (shape.type !== "text") {
    if (shape.linkedChannelId !== undefined || shape.private === true || (shape.allowedRoles?.length ?? 0) > 0) return fail("bad-input");
    return ok({});
  }
  if (shape.linkedChannelId !== undefined) {
    const target = group.channels.find((c) => c.id === shape.linkedChannelId);
    if (!target || isTextChannel(target)) return fail("bad-input");
    if (shape.private === true) return fail("bad-input");
    return ok({ linkedChannelId: target.id });
  }
  if (shape.private !== true) {
    if ((shape.allowedRoles?.length ?? 0) > 0) return fail("bad-input");
    return ok({});
  }
  const wanted = shape.allowedRoles ?? [];
  if (wanted.length > CHANNEL_ACCESS_LIMITS.allowedRoles || new Set(wanted).size !== wanted.length) return fail("bad-input");
  const known = new Set((group.roles ?? []).map((r) => r.id));
  if (!wanted.every((id) => typeof id === "string" && known.has(id))) return fail("bad-input");
  return ok({ private: true, allowedRoles: [...wanted] });
}

/** Texto curto de "quem enxerga" para o registro de moderação. */
export function describeAccess(group: GroupRecord, channel: ChannelRecord): string {
  if (channel.linkedChannelId) {
    const parent = group.channels.find((c) => c.id === channel.linkedChannelId);
    return `vinculado a ${parent?.name ?? "um canal apagado"}`;
  }
  if (!isPrivateChannel(channel)) return "público";
  const count = channel.allowedRoles?.length ?? 0;
  return count === 0 ? "privado (só a equipe)" : `privado (${count} ${count === 1 ? "cargo" : "cargos"})`;
}
