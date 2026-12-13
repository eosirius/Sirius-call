// Menções (@nome) nas mensagens dos canais de constelação. Só valem para quem é membro do grupo e só `@nome` de uma pessoa:
// não existe @everyone nem @here (qualquer um poderia incomodar o grupo todo). Conversa direta não tem menções
// (a outra pessoa já é avisada de toda mensagem).

import { groupOfChannel, nameInGroup } from "../groups/nicknames.js";
import type { DbStore } from "../storage/database.js";

export const MAX_MENTIONS = 10;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * As pessoas do grupo mencionadas em `body` ("@Mara", "@mara"). O nome vale como a pessoa aparece na constelação
 * (apelido, se tiver). Nomes mais longos vêm primeiro ("@Ana.Lu" antes de "@Ana"), e um nome só conta se o que vem depois
 * não continua o nome (@Maraca não menciona a Mara).
 */
export function mentionsIn(db: DbStore, channelId: string, body: string): { id: string; name: string }[] {
  if (!body.includes("@")) return [];
  const group = groupOfChannel(db, channelId);
  if (!group) return [];
  const accounts = db.get().users;
  const people = group.memberIds
    .map((id) => ({ id, name: nameInGroup(group, id, accounts.find((u) => u.id === id)?.username ?? "") }))
    .filter((p) => p.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);
  const found = new Map<string, string>();
  let rest = body;
  for (const person of people) {
    const pattern = new RegExp(`(^|[\\s(])@${escapeRegex(person.name)}(?![\\p{L}\\p{N}_.-])`, "iu");
    if (pattern.test(rest)) {
      found.set(person.id, person.name);
      rest = rest.replace(new RegExp(`(^|[\\s(])@${escapeRegex(person.name)}(?![\\p{L}\\p{N}_.-])`, "giu"), "$1");
    }
    if (found.size >= MAX_MENTIONS) break;
  }
  return [...found].map(([id, name]) => ({ id, name }));
}
