// Caixa de menções: as mensagens recentes que citam a pessoa (@nome, @apelido, @todos, @cargo dela).
// As menções são calculadas na hora (chat/mentions.ts), então aqui o servidor procura o "@nome" nos canais que a pessoa lê
// e só deixa passar o que `mentionsIn` confirma de verdade (quem escreveu precisa poder mencionar, o nome não pode continuar em outra palavra).

import { visibleChannels } from "../groups/channelAccess.js";
import { isGuestId } from "../auth/sessions.js";
import { mentionsIn } from "../chat/mentions.js";
import { listGroupsFor } from "../groups/groups.js";
import { nameInGroup } from "../groups/nicknames.js";
import { standingOf } from "../groups/roles.js";
import { getAvatar } from "../profile/profile.js";
import type { MessageStore } from "../chat/store.js";
import type { DbStore } from "../storage/database.js";
import { foldText, snippetAround } from "./fold.js";
import type { MessageHit } from "./search.js";

export const MENTION_LIMITS = { results: 30, scanPerNeedle: 60, needles: 12 } as const;

/** Os textos "@..." a procurar: o meu nome na constelação, o nome da conta, @todos e os cargos que eu tenho. Já sem acento e sem maiúsculas. */
export function mentionNeedles(db: DbStore, subjectId: string): string[] {
  const data = db.get();
  const real = isGuestId(subjectId) ? (data.sessions.find((s) => s.subjectId === subjectId)?.displayName ?? null) : (data.users.find((u) => u.id === subjectId)?.username ?? null);
  const names = new Set<string>(["todos"]);
  if (real) names.add(real);
  for (const group of listGroupsFor(db, subjectId)) {
    if (real) names.add(nameInGroup(group, subjectId, real));
    const mine = standingOf(group, subjectId);
    for (const role of group.roles ?? []) if (mine?.roleIds.includes(role.id)) names.add(role.name);
  }
  return [...names]
    .map((n) => n.trim())
    .filter((n) => n.length > 0)
    .map((n) => `@${foldText(n)}`)
    .filter((n, i, all) => all.indexOf(n) === i)
    .slice(0, MENTION_LIMITS.needles);
}

/** As menções mais recentes a `subjectId` (nunca as que ele mesmo escreveu), da mais nova para a mais antiga. */
export async function recentMentions(db: DbStore, store: MessageStore, subjectId: string): Promise<MessageHit[]> {
  const data = db.get();
  const groups = listGroupsFor(db, subjectId);
  const channelInfo = new Map<string, { name: string; group: (typeof groups)[number] }>();
  for (const group of groups) for (const channel of visibleChannels(group, subjectId)) channelInfo.set(channel.id, { name: channel.name, group });
  const ids = [...channelInfo.keys()];
  if (ids.length === 0) return [];

  const found = new Map<string, { message: Awaited<ReturnType<MessageStore["search"]>>[number]; needle: string }>();
  const needles = mentionNeedles(db, subjectId);
  for (const needle of needles) {
    for (const message of await store.search(ids, needle, MENTION_LIMITS.scanPerNeedle)) if (!found.has(`${message.channelId}#${message.id}`)) found.set(`${message.channelId}#${message.id}`, { message, needle });
  }

  const out: MessageHit[] = [];
  const ordered = [...found.values()].sort((a, b) => b.message.createdAt - a.message.createdAt || b.message.id - a.message.id);
  for (const { message, needle } of ordered) {
    if (out.length >= MENTION_LIMITS.results) break;
    if (message.authorId === subjectId) continue;
    const info = channelInfo.get(message.channelId);
    if (!info) continue;
    // A confirmação de verdade: só vale se a regra das menções diz que esta mensagem cita a pessoa.
    if (!mentionsIn(db, message.channelId, message.body, message.authorId).some((m) => m.id === subjectId)) continue;
    const realName = isGuestId(message.authorId) ? message.authorName : (data.users.find((u) => u.id === message.authorId)?.username ?? message.authorName);
    out.push({
      id: message.id,
      channelId: message.channelId,
      channelName: info.name,
      groupId: info.group.id,
      groupName: info.group.name,
      direct: false,
      authorId: message.authorId,
      authorName: isGuestId(message.authorId) ? message.authorName : nameInGroup(info.group, message.authorId, realName),
      avatar: getAvatar(db, { kind: isGuestId(message.authorId) ? "guest" : "user", subjectId: message.authorId }),
      snippet: snippetAround(message.body, needle),
      threadId: message.threadId ?? null,
      threadTitle: null,
      createdAt: message.createdAt,
    });
  }
  return out;
}
