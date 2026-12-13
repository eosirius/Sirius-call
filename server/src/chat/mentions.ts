// Menções nas mensagens dos canais de constelação. `@nome` menciona UMA pessoa do grupo. Também existem:
//  - `@todos`: todo mundo do grupo (só quem tem a permissão "chat.mention-all");
//  - `@NomeDoCargo`: todo mundo que tem o cargo (qualquer um, se o cargo é "mencionável"; senão só quem tem "chat.mention-all").
// Conversa direta não tem menções (a outra pessoa já é avisada de toda mensagem).

import { groupOfChannel, nameInGroup } from "../groups/nicknames.js";
import { can, standingOf } from "../groups/roles.js";
import type { DbStore } from "../storage/database.js";

export const MAX_MENTIONS = 10;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patternOf = (name: string, flags: string) => new RegExp(`(^|[\\s(])@${escapeRegex(name)}(?![\\p{L}\\p{N}_.-])`, flags);

/** Uma menção coletiva que valeu: "todos" (roleId null) ou um cargo. */
export interface MentionTag {
  name: string;
  roleId: string | null;
}

interface Resolved {
  people: Map<string, string>;
  tags: MentionTag[];
}

function resolve(db: DbStore, channelId: string, body: string, authorId?: string): Resolved {
  const out: Resolved = { people: new Map(), tags: [] };
  if (!body.includes("@")) return out;
  const group = groupOfChannel(db, channelId);
  if (!group) return out;
  const accounts = db.get().users;
  const nameOf = (id: string) => nameInGroup(group, id, accounts.find((u) => u.id === id)?.username ?? "");

  // Menções coletivas primeiro (os nomes de cargo podem ser longos), só se a pessoa que escreveu pode.
  let rest = body;
  const author = authorId ? standingOf(group, authorId) : null;
  if (author) {
    const everyone = can(author, "chat.mention-all");
    const targets: { name: string; roleId: string | null; ids: string[] }[] = [];
    if (everyone) targets.push({ name: "todos", roleId: null, ids: group.memberIds.filter((id) => id !== authorId) });
    for (const role of group.roles ?? []) {
      if (!role.mentionable && !everyone) continue;
      const ids = group.memberIds.filter((id) => standingOf(group, id)?.roleIds.includes(role.id));
      targets.push({ name: role.name, roleId: role.id, ids });
    }
    targets.sort((a, b) => b.name.length - a.name.length);
    for (const t of targets) {
      if (!patternOf(t.name, "iu").test(rest)) continue;
      rest = rest.replace(patternOf(t.name, "giu"), "$1");
      out.tags.push({ name: t.name, roleId: t.roleId });
      for (const id of t.ids) if (id !== authorId) out.people.set(id, nameOf(id) || "Convidado");
    }
  }

  const people = group.memberIds
    .map((id) => ({ id, name: nameOf(id) }))
    .filter((p) => p.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);
  let direct = 0;
  for (const person of people) {
    if (patternOf(person.name, "iu").test(rest)) {
      out.people.set(person.id, person.name);
      rest = rest.replace(patternOf(person.name, "giu"), "$1");
      direct++;
    }
    if (direct >= MAX_MENTIONS) break;
  }
  return out;
}

/**
 * As pessoas do grupo mencionadas em `body` ("@Mara", "@mara"). O nome vale como a pessoa aparece na constelação
 * (apelido, se tiver). Nomes mais longos vêm primeiro ("@Ana.Lu" antes de "@Ana"), e um nome só conta se o que vem depois
 * não continua o nome (@Maraca não menciona a Mara). Com `authorId`, @todos e @cargo também entram (se a pessoa pode).
 */
export function mentionsIn(db: DbStore, channelId: string, body: string, authorId?: string): { id: string; name: string }[] {
  return [...resolve(db, channelId, body, authorId).people].map(([id, name]) => ({ id, name }));
}

/** As menções coletivas (@todos, @cargo) que valeram numa mensagem: o app as destaca no texto. */
export function mentionTagsIn(db: DbStore, channelId: string, body: string, authorId: string): MentionTag[] {
  return resolve(db, channelId, body, authorId).tags;
}
