// Tipos de canal do lado do app. O servidor decide quem enxerga o quê (server/src/groups/channelAccess.ts): a lista de canais que
// chega já vem só com os canais que a pessoa pode ver. Aqui ficam os nomes, os textos e o corte entre voz e texto.
import type { Channel, Group } from "./api";

export type ChannelKind = "voice" | "stage" | "text";

export function channelKind(channel: Pick<Channel, "type">): ChannelKind {
  return channel.type === "text" ? "text" : channel.type === "stage" ? "stage" : "voice";
}

/** Canal só de texto: não tem chamada (não entra na lista de salas de voz nem tem botão de entrar). */
export function isTextOnly(channel: Pick<Channel, "type">): boolean {
  return channel.type === "text";
}

/** Os canais com chamada (voz e palco), na ordem da constelação. */
export function voiceChannels(group: Pick<Group, "channels"> | null | undefined): Channel[] {
  return (group?.channels ?? []).filter((c) => !isTextOnly(c));
}

/** Os canais de texto próprios (os que o servidor marca como `text`), na ordem da constelação. */
export function textChannels(group: Pick<Group, "channels"> | null | undefined): Channel[] {
  return (group?.channels ?? []).filter(isTextOnly);
}

/** O canal de voz ou de palco a que um canal de texto está vinculado, se existir e eu o enxergar. */
export function linkedParent(group: Pick<Group, "channels">, channel: Pick<Channel, "linkedChannelId">): Channel | null {
  if (!channel.linkedChannelId) return null;
  return group.channels.find((c) => c.id === channel.linkedChannelId) ?? null;
}

/** O texto de dica (tooltip) de cada linha de chat: "Chat do canal de voz", "Canal de texto", "Canal privado"... */
export function textRowTitle(group: Pick<Group, "channels">, channel: Channel): string {
  if (!isTextOnly(channel)) return `Chat do canal de voz ${channel.name}`;
  if (channel.private) return `Canal privado ${channel.name}: só a equipe e os cargos liberados enxergam`;
  const parent = linkedParent(group, channel);
  if (parent) return `Chat do canal de voz ${parent.name}`;
  return `Canal de texto ${channel.name}`;
}

/** Como um canal se chama no menu e nos diálogos. */
export function kindLabel(channel: Pick<Channel, "type">): string {
  const kind = channelKind(channel);
  return kind === "text" ? "Canal de texto" : kind === "stage" ? "Canal de palco" : "Canal de voz";
}

/** O que o diálogo de criar e o de editar guardam sobre vínculo e privacidade de um canal de texto. */
export interface TextChannelAccess {
  /** "casual" = só texto; "linked" = vinculado a um canal de voz/palco (fica público). */
  mode: "casual" | "linked";
  linkedChannelId: string;
  private: boolean;
  allowedRoles: string[];
}

export function accessOf(channel: Channel | null): TextChannelAccess {
  return {
    mode: channel?.linkedChannelId ? "linked" : "casual",
    linkedChannelId: channel?.linkedChannelId ?? "",
    private: channel?.private === true,
    allowedRoles: channel?.allowedRoles ?? [],
  };
}

/** Os campos que vão para o servidor ao criar um canal de texto. */
export function createFields(access: TextChannelAccess): { linkedChannelId?: string; private?: boolean; allowedRoles?: string[] } {
  if (access.mode === "linked" && access.linkedChannelId) return { linkedChannelId: access.linkedChannelId };
  return access.private ? { private: true, allowedRoles: access.allowedRoles } : {};
}

/** Os campos que vão para o servidor ao editar (desvincular = null). */
export function editFields(access: TextChannelAccess): { linkedChannelId: string | null; private: boolean; allowedRoles: string[] } {
  if (access.mode === "linked" && access.linkedChannelId) return { linkedChannelId: access.linkedChannelId, private: false, allowedRoles: [] };
  return { linkedChannelId: null, private: access.private, allowedRoles: access.private ? access.allowedRoles : [] };
}

/** Mudou alguma coisa de vínculo ou privacidade? */
export function sameAccess(a: TextChannelAccess, b: TextChannelAccess): boolean {
  const roles = (x: TextChannelAccess) => [...x.allowedRoles].sort().join(",");
  return a.mode === b.mode && (a.mode === "linked" ? a.linkedChannelId === b.linkedChannelId : a.private === b.private && (!a.private || roles(a) === roles(b)));
}

/**
 * O canal de texto que serve de chat dentro da chamada de um canal de voz/palco: o primeiro texto VINCULADO a ele que a
 * pessoa vê (a lista do servidor já traz só o que ela pode ver); sem vínculo, o chat embutido do próprio canal de voz.
 */
export function callChatChannelId(group: Pick<Group, "channels"> | null | undefined, voiceChannelId: string): string {
  const linked = group?.channels.find((c) => c.type === "text" && c.linkedChannelId === voiceChannelId);
  return linked ? linked.id : voiceChannelId;
}

/** Os dois chats que contam como "o chat daqui" numa chamada: o embutido da voz e o texto vinculado (se houver). */
export function callChatChannelIds(group: Pick<Group, "channels"> | null | undefined, voiceChannelId: string): string[] {
  const linked = callChatChannelId(group, voiceChannelId);
  return linked === voiceChannelId ? [voiceChannelId] : [voiceChannelId, linked];
}

/**
 * A nova ordem (todos os ids) ao mover um canal um lugar para cima ou para baixo DENTRO da própria seção (voz/palco ou texto):
 * ele troca de lugar com o vizinho da mesma seção. Devolve null se já está na ponta ou se o canal não existe.
 */
export function movedOrder(group: Pick<Group, "channels">, channelId: string, direction: "up" | "down"): string[] | null {
  const target = group.channels.find((c) => c.id === channelId);
  if (!target) return null;
  const text = isTextOnly(target);
  const section = group.channels.filter((c) => isTextOnly(c) === text);
  const at = section.findIndex((c) => c.id === channelId);
  const neighbor = section[direction === "up" ? at - 1 : at + 1];
  if (!neighbor) return null;
  const ids = group.channels.map((c) => c.id);
  const a = ids.indexOf(channelId);
  const b = ids.indexOf(neighbor.id);
  ids[a] = neighbor.id;
  ids[b] = channelId;
  return ids;
}

/** Uma "pasta" da barra lateral: a categoria (null = canais soltos) e os canais dela, na ordem da constelação. */
export interface CategorySection {
  category: { id: string; name: string } | null;
  channels: Channel[];
}

/**
 * Agrupa canais por categoria: primeiro os soltos, depois cada categoria na ordem da constelação. Categoria sem canais
 * visíveis some para quem não gere canais (quem gere vê a pasta vazia, para poder arrumá-la). Canal que aponta para uma
 * categoria que não existe mais cai nos soltos.
 */
export function categorySections(group: Pick<Group, "categories">, channels: Channel[], showEmpty: boolean): CategorySection[] {
  const categories = group.categories ?? [];
  const known = new Set(categories.map((c) => c.id));
  const loose = channels.filter((c) => !c.categoryId || !known.has(c.categoryId));
  const out: CategorySection[] = [];
  if (loose.length > 0) out.push({ category: null, channels: loose });
  for (const category of categories) {
    const inside = channels.filter((c) => c.categoryId === category.id);
    if (inside.length > 0 || showEmpty) out.push({ category, channels: inside });
  }
  return out;
}

/** Os canais na ordem da lista "Canais de Texto" da barra lateral (soltos primeiro, depois cada categoria). */
export function chatOrder(group: Pick<Group, "categories" | "channels"> | null | undefined): Channel[] {
  if (!group) return [];
  return categorySections(group, group.channels, false).flatMap((section) => section.channels);
}

/**
 * O canal vizinho de `currentId` na lista (`-1` = anterior, `1` = próximo), dando a volta no fim.
 * Sem canal aberto na lista (conversa direta, tela de amigos): o próximo é o primeiro e o anterior é o último.
 */
export function neighborChannel(order: readonly Channel[], currentId: string | null, direction: -1 | 1): Channel | null {
  if (order.length === 0) return null;
  const index = currentId === null ? -1 : order.findIndex((c) => c.id === currentId);
  if (index === -1) return direction === 1 ? order[0] : order[order.length - 1];
  return order[(index + direction + order.length) % order.length];
}

/**
 * O próximo canal (ou o anterior) com mensagens não lidas, dando a volta e pulando o aberto. null se nenhum outro tem.
 * `unread(id)` devolve quantas não lidas o canal tem.
 */
export function neighborUnreadChannel(order: readonly Channel[], currentId: string | null, direction: -1 | 1, unread: (id: string) => number): Channel | null {
  if (order.length === 0) return null;
  const start = currentId === null ? -1 : order.findIndex((c) => c.id === currentId);
  for (let step = 1; step <= order.length; step++) {
    const index = start === -1 ? (direction === 1 ? step - 1 : order.length - step) : (((start + direction * step) % order.length) + order.length) % order.length;
    const candidate = order[index];
    if (candidate.id !== currentId && unread(candidate.id) > 0) return candidate;
  }
  return null;
}
