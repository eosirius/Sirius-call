// Amizades: pedidos, aceitar, remover, bloquear e o status que cada pessoa mostra.
// Tudo vive no mesmo documento do resto do banco (friendships, blocks, dms), então funciona igual em arquivo e Postgres.

import type { DbStore } from "../storage/database.js";
import type { BlockRecord, FriendshipRecord, Presence } from "../storage/types.js";

/** Limites para a lista de amigos de um grupo de amigos não crescer sem controle. */
export const FRIEND_LIMITS = {
  friends: 100,
  /** Pedidos que a pessoa enviou e ainda não foram respondidos. */
  outgoing: 20,
  /** Pedidos esperando resposta dela: passou disso, os novos são descartados em silêncio. */
  incoming: 50,
  blocks: 100,
} as const;

export type FriendError =
  | "not-found"
  | "self"
  | "already-friends"
  | "already-sent"
  | "blocked"
  | "limit"
  /** Quem pediu (ou aceitou) já tem o máximo de amigos. */
  | "friends-full"
  /** A outra pessoa já tem o máximo de amigos: não adianta enviar ou aceitar. */
  | "target-full";
export type FriendResult<T> = { ok: true; value: T } | { ok: false; error: FriendError };

const ok = <T>(value: T): FriendResult<T> => ({ ok: true, value });
const fail = (error: FriendError): FriendResult<never> => ({ ok: false, error });

/** O formato de uma id de conta (o que as rotas aceitam em `/:userId`). */
export const USER_ID = /^usr_[0-9a-f]{16}$/;

/** O par em ordem alfabética: um registro por par, não importa quem pediu. */
export function pairOf(x: string, y: string): [string, string] {
  return x < y ? [x, y] : [y, x];
}

function relationIn(list: FriendshipRecord[], x: string, y: string): FriendshipRecord | undefined {
  const [a, b] = pairOf(x, y);
  return list.find((f) => f.a === a && f.b === b);
}

function otherOf(f: FriendshipRecord, me: string): string {
  return f.a === me ? f.b : f.a;
}

// ---- Consultas ----------------------------------------------------------------------------------

export function areFriends(db: DbStore, x: string, y: string): boolean {
  return relationIn(db.get().friendships, x, y)?.status === "accepted";
}

export function friendIdsOf(db: DbStore, id: string): string[] {
  return db
    .get()
    .friendships.filter((f) => f.status === "accepted" && (f.a === id || f.b === id))
    .map((f) => otherOf(f, id));
}

export function incomingOf(db: DbStore, id: string): FriendshipRecord[] {
  return db.get().friendships.filter((f) => f.status === "pending" && f.requesterId !== id && (f.a === id || f.b === id));
}

export function outgoingOf(db: DbStore, id: string): FriendshipRecord[] {
  return db.get().friendships.filter((f) => f.status === "pending" && f.requesterId === id);
}

export function blocksOf(db: DbStore, id: string): BlockRecord[] {
  return db.get().blocks.filter((b) => b.blockerId === id);
}

/** `blockerId` bloqueou `blockedId`? (a ordem importa) */
export function hasBlocked(db: DbStore, blockerId: string, blockedId: string): boolean {
  return db.get().blocks.some((b) => b.blockerId === blockerId && b.blockedId === blockedId);
}

export const PRESENCE_VALUES: readonly Presence[] = ["online", "idle", "dnd", "invisible"];
/** A duração mais longa que o menu aceita (7 dias, em minutos). Sem duração, o modo vale até a pessoa mudar. */
export const PRESENCE_MAX_MINUTES = 7 * 24 * 60;

export function isPresence(value: unknown): value is Presence {
  return typeof value === "string" && (PRESENCE_VALUES as readonly string[]).includes(value);
}

/** O modo de status que vale AGORA: um modo com duração que já passou volta a "online" sem ninguém precisar gravar nada. */
export function presenceOf(db: DbStore, id: string, now: number = Date.now()): Presence {
  const user = db.get().users.find((u) => u.id === id);
  if (!user || !isPresence(user.presence) || user.presence === "online") return "online";
  if (typeof user.presenceUntil === "number" && user.presenceUntil <= now) return "online";
  return user.presence;
}

/** O que os outros veem de quem está com o app aberto: Disponível, Ausente ou Não perturbar (Invisível já virou offline antes). */
export function visibleMode(mode: Presence): "online" | "idle" | "dnd" {
  return mode === "idle" || mode === "dnd" ? mode : "online";
}

/** Quando o modo atual vence (ms), ou null se vale até a pessoa mudar (ou se é "online"). */
export function presenceUntilOf(db: DbStore, id: string, now: number = Date.now()): number | null {
  if (presenceOf(db, id, now) === "online") return null;
  const until = db.get().users.find((u) => u.id === id)?.presenceUntil;
  return typeof until === "number" ? until : null;
}

/** Acha uma conta pelo nome de usuário (maiúsculas não importam). */
export function findUserByUsername(db: DbStore, username: string): { id: string; username: string } | null {
  const key = username.trim().toLowerCase();
  const user = db.get().users.find((u) => u.usernameKey === key);
  return user ? { id: user.id, username: user.username } : null;
}

export function userExists(db: DbStore, id: string): boolean {
  return db.get().users.some((u) => u.id === id);
}

/** As duas pessoas estão no mesmo grupo? (pedir amizade pela tripulação só vale entre quem se vê) */
export function shareGroup(db: DbStore, x: string, y: string): boolean {
  return db.get().groups.some((g) => g.memberIds.includes(x) && g.memberIds.includes(y));
}

/** Quantos amigos (amizades aceitas) `id` tem. */
function countFriends(list: FriendshipRecord[], id: string): number {
  return list.filter((f) => f.status === "accepted" && (f.a === id || f.b === id)).length;
}

// ---- Alterações ---------------------------------------------------------------------------------

/**
 * Envia um pedido de amizade. Se a outra pessoa já tinha pedido a você, vira amizade na hora.
 * Quem foi bloqueado por `targetId` recebe "pending" como se tivesse dado certo, sem nada gravado: bloquear não avisa ninguém.
 */
export async function sendRequest(
  db: DbStore,
  requesterId: string,
  targetId: string,
  now: number = Date.now()
): Promise<FriendResult<{ state: "pending" | "accepted"; stored: boolean }>> {
  if (requesterId === targetId) return fail("self");
  return db.update((data) => {
    if (!data.users.some((u) => u.id === targetId)) return fail("not-found");
    if (data.blocks.some((b) => b.blockerId === requesterId && b.blockedId === targetId)) return fail("blocked");
    if (data.blocks.some((b) => b.blockerId === targetId && b.blockedId === requesterId)) {
      return ok({ state: "pending" as const, stored: false });
    }

    const existing = relationIn(data.friendships, requesterId, targetId);
    if (existing?.status === "accepted") return fail("already-friends");
    if (existing) {
      if (existing.requesterId === requesterId) return fail("already-sent");
      // O outro lado já tinha pedido: os dois querem, então são amigos (se nenhum dos dois estiver no limite).
      if (countFriends(data.friendships, requesterId) >= FRIEND_LIMITS.friends) return fail("friends-full");
      if (countFriends(data.friendships, targetId) >= FRIEND_LIMITS.friends) return fail("target-full");
      existing.status = "accepted";
      existing.acceptedAt = now;
      return ok({ state: "accepted" as const, stored: true });
    }

    const mine = (id: string) => data.friendships.filter((f) => f.a === id || f.b === id);
    if (data.friendships.filter((f) => f.status === "pending" && f.requesterId === requesterId).length >= FRIEND_LIMITS.outgoing) {
      return fail("limit");
    }
    if (countFriends(data.friendships, requesterId) >= FRIEND_LIMITS.friends) return fail("friends-full");
    // A outra pessoa já tem 100 amigos: ela não conseguiria aceitar, então avisa já (e não deixa um pedido preso).
    if (countFriends(data.friendships, targetId) >= FRIEND_LIMITS.friends) return fail("target-full");
    if (mine(targetId).filter((f) => f.status === "pending" && f.requesterId !== targetId).length >= FRIEND_LIMITS.incoming) {
      return ok({ state: "pending" as const, stored: false });
    }

    const [a, b] = pairOf(requesterId, targetId);
    data.friendships.push({ a, b, requesterId, status: "pending", createdAt: now });
    return ok({ state: "pending" as const, stored: true });
  });
}

/** Aceita o pedido que `otherId` enviou a `me`. */
export async function acceptRequest(db: DbStore, me: string, otherId: string, now: number = Date.now()): Promise<FriendResult<true>> {
  return db.update((data) => {
    const f = relationIn(data.friendships, me, otherId);
    if (!f || f.status !== "pending" || f.requesterId !== otherId) return fail("not-found");
    if (countFriends(data.friendships, me) >= FRIEND_LIMITS.friends) return fail("friends-full");
    // O outro lado pode ter chegado aos 100 depois de enviar o pedido.
    if (countFriends(data.friendships, otherId) >= FRIEND_LIMITS.friends) return fail("target-full");
    f.status = "accepted";
    f.acceptedAt = now;
    return ok(true as const);
  });
}

/** Tira a relação com `otherId`, seja qual for: desfaz a amizade, recusa o pedido recebido ou cancela o enviado. */
export async function removeRelation(db: DbStore, me: string, otherId: string): Promise<FriendResult<"friend" | "incoming" | "outgoing">> {
  return db.update((data) => {
    const f = relationIn(data.friendships, me, otherId);
    if (!f) return fail("not-found");
    data.friendships = data.friendships.filter((x) => x !== f);
    return ok(f.status === "accepted" ? ("friend" as const) : f.requesterId === me ? ("outgoing" as const) : ("incoming" as const));
  });
}

/** Bloqueia: desfaz qualquer amizade ou pedido entre os dois. O histórico de mensagens diretas fica guardado, mas inacessível. */
export async function blockUser(db: DbStore, me: string, otherId: string, now: number = Date.now()): Promise<FriendResult<true>> {
  if (me === otherId) return fail("self");
  return db.update((data) => {
    if (!data.users.some((u) => u.id === otherId)) return fail("not-found");
    if (data.blocks.some((b) => b.blockerId === me && b.blockedId === otherId)) return ok(true as const);
    if (data.blocks.filter((b) => b.blockerId === me).length >= FRIEND_LIMITS.blocks) return fail("limit");
    data.blocks.push({ blockerId: me, blockedId: otherId, createdAt: now });
    data.friendships = data.friendships.filter((f) => !(f.a === pairOf(me, otherId)[0] && f.b === pairOf(me, otherId)[1]));
    return ok(true as const);
  });
}

export async function unblockUser(db: DbStore, me: string, otherId: string): Promise<boolean> {
  return db.update((data) => {
    const before = data.blocks.length;
    data.blocks = data.blocks.filter((b) => !(b.blockerId === me && b.blockedId === otherId));
    return data.blocks.length < before;
  });
}

/**
 * Troca o modo de status. `minutes` (1 a 7 dias) é por quanto tempo vale antes de voltar a "online"; sem ele vale até a pessoa
 * mudar. "online" nunca tem duração. Devolve quando vence (ms) ou null.
 */
export async function setPresence(db: DbStore, id: string, presence: Presence, minutes?: number, now: number = Date.now()): Promise<number | null> {
  const until = presence !== "online" && minutes !== undefined ? now + minutes * 60_000 : null;
  await db.update((data) => {
    const user = data.users.find((u) => u.id === id);
    if (!user) return;
    user.presence = presence;
    if (until !== null) user.presenceUntil = until;
    else delete user.presenceUntil;
    // Escolha da pessoa: o Ausente automático deixa de valer (ela mandou nisso).
    delete user.presenceAuto;
  });
  return until;
}

/** O modo atual é um "Ausente" que veio da inatividade (e não de uma escolha da pessoa). */
export function isAutoAway(db: DbStore, id: string, now: number = Date.now()): boolean {
  return presenceOf(db, id, now) === "idle" && db.get().users.find((u) => u.id === id)?.presenceAuto === true;
}

/**
 * O app avisa que a pessoa ficou parada ("away") ou voltou ("back"). "away" só vale se ela está Disponível: nunca passa por cima de
 * Não perturbar, Invisível, nem de um Ausente que ela mesma escolheu. "back" só desfaz um Ausente automático.
 * Devolve se algo mudou e o modo vigente.
 */
export async function autoAway(db: DbStore, id: string, kind: "away" | "back", now: number = Date.now()): Promise<{ applied: boolean; presence: Presence }> {
  return db.update((data) => {
    const user = data.users.find((u) => u.id === id);
    if (!user) return { applied: false, presence: "online" as Presence };
    const current = presenceOf(db, id, now);
    if (kind === "away") {
      if (current !== "online") return { applied: false, presence: current };
      user.presence = "idle";
      user.presenceAuto = true;
      delete user.presenceUntil;
      return { applied: true, presence: "idle" as Presence };
    }
    if (current !== "idle" || user.presenceAuto !== true) return { applied: false, presence: current };
    user.presence = "online";
    delete user.presenceAuto;
    delete user.presenceUntil;
    return { applied: true, presence: "online" as Presence };
  });
}
