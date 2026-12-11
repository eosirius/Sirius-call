// Apelido por constelação: cada pessoa (só contas) pode ter um nome só seu em cada constelação, sem mudar o nome da conta
// nem o das outras constelações. Fica em `GroupRecord.nicknames`. Sem apelido, vale o nome da conta.

import { isGuestId } from "../auth/sessions.js";
import { sanitizeUsername } from "../lib/validate.js";
import type { DbStore } from "../storage/database.js";
import type { GroupRecord } from "../storage/types.js";
import { channelIdOfRoom, isChannelRoom } from "./groups.js";
import { fail, ok, type GroupResult } from "./result.js";
import { roleOf } from "./roles.js";

/** Tamanho máximo do apelido (o mesmo do nome de exibição). */
export const NICKNAME_MAX = 24;

/** O apelido da pessoa nesta constelação, ou null. */
export function nicknameOf(group: GroupRecord, subjectId: string): string | null {
  return group.nicknames?.[subjectId] ?? null;
}

/** O nome a mostrar nesta constelação: o apelido, ou `fallback` (o nome da conta) se não tem. */
export function nameInGroup(group: GroupRecord, subjectId: string, fallback: string): string {
  return nicknameOf(group, subjectId) ?? fallback;
}

/** A constelação dona de um canal (por id do canal), ou undefined (conversa direta, sala inexistente...). */
export function groupOfChannel(db: DbStore, channelId: string): GroupRecord | undefined {
  return db.get().groups.find((g) => g.channels.some((c) => c.id === channelId));
}

/** O nome da pessoa numa sala de chamada: o apelido se a sala é um canal de constelação, senão `fallback`. */
export function nameInRoom(db: DbStore, subjectId: string, roomName: string, fallback: string): string {
  if (!isChannelRoom(roomName)) return fallback;
  const group = groupOfChannel(db, channelIdOfRoom(roomName));
  return group ? nameInGroup(group, subjectId, fallback) : fallback;
}

/**
 * Lê o apelido enviado pelo app: texto de 1 a 24 caracteres (espaços repetidos e caracteres de controle saem).
 * Vazio ou null = tirar o apelido. Devolve `undefined` se o valor é inválido.
 */
export function parseNickname(input: unknown): string | null | undefined {
  if (input === null) return null;
  if (typeof input !== "string") return undefined;
  if (input.trim().length === 0) return null;
  return sanitizeUsername(input) ?? undefined;
}

/**
 * Define (ou tira, com null) o apelido de quem pede, na constelação. Só contas que são membros. Cada pessoa mexe só no
 * próprio apelido. Devolve o apelido gravado.
 */
export async function setNickname(db: DbStore, actorId: string, groupId: string, nickname: string | null): Promise<GroupResult<{ nickname: string | null }>> {
  if (isGuestId(actorId)) return fail("forbidden");
  return db.update((data) => {
    const group = data.groups.find((g) => g.id === groupId);
    if (!group || !roleOf(group, actorId)) return fail("not-found");
    if (nickname === null) {
      if (group.nicknames) delete group.nicknames[actorId];
    } else {
      group.nicknames = { ...(group.nicknames ?? {}), [actorId]: nickname };
    }
    return ok({ nickname });
  });
}

/** O nome atual da conta (o de entrar), ou null se a conta não existe mais. */
export function accountNameOf(db: DbStore, subjectId: string): string | null {
  return db.get().users.find((u) => u.id === subjectId)?.username ?? null;
}
