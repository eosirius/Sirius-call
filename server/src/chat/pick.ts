// "/quem [pergunta]": sorteia uma pessoa de quem está neste canal (ou os dois de uma conversa direta). O texto final vai para o chat
// como mensagem comum de quem escreveu o comando. Nada é guardado além da mensagem.
import { randomInt } from "node:crypto";
import { nameInGroup } from "../groups/nicknames.js";
import type { DbStore } from "../storage/database.js";

export interface Candidate {
  id: string;
  name: string;
}

/** O nome mostrado de alguém: o apelido da constelação, o nome da conta ou o do convidado. null se a conta já não existe. */
function nameOf(db: DbStore, groupId: string | null, id: string): string | null {
  const data = db.get();
  const group = groupId ? data.groups.find((g) => g.id === groupId) : undefined;
  const account = data.users.find((u) => u.id === id);
  if (account) return group ? nameInGroup(group, id, account.username) : account.username;
  const guest = data.sessions.find((s) => s.subjectId === id);
  return guest ? guest.displayName : null;
}

/** Quem pode ser sorteado: quem enxerga o canal (`recipients`), na ordem dada, sem repetir e sem contas que sumiram. */
export function pickCandidates(db: DbStore, groupId: string | null, recipients: readonly string[]): Candidate[] {
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const id of recipients) {
    if (seen.has(id)) continue;
    seen.add(id);
    const name = nameOf(db, groupId, id);
    if (name !== null) out.push({ id, name });
  }
  return out;
}

/** Sorteia um (`rng(n)` devolve 0..n-1). Lista vazia: null. */
export function pickOne<T>(items: readonly T[], rng: (n: number) => number = randomInt): T | null {
  if (items.length === 0) return null;
  return items[rng(items.length)] ?? null;
}

/** O texto da mensagem: "🎯 quem paga a pizza? → Ana" (com pergunta) ou "🎯 Sorteado: Ana". */
export function pickBody(question: string, name: string): string {
  return question === "" ? `🎯 Sorteado: ${name}` : `🎯 ${question} → ${name}`;
}
