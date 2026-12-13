import { randomInt } from "node:crypto";
import type { DbStore } from "../storage/database.js";
import type { GroupRecord, InviteRecord } from "../storage/types.js";
import { authorizedGroup, GROUP_LIMITS, recordJoin } from "./groups.js";
import { fail, ok, type GroupResult } from "./result.js";
import { pushAudit } from "./audit.js";
import { outranks, standingOf } from "./roles.js";

export const INVITE_LIMITS = {
  /** Convites ativos ao mesmo tempo, por grupo. */
  activePerGroup: 10,
  maxUsesCap: 100,
} as const;

// Sem I, L, O, 0 e 1, que se confundem quando o código é lido ou digitado.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Validades que o dono pode escolher. */
export const INVITE_TTL_MS = {
  "1h": HOUR,
  "1d": DAY,
  "7d": 7 * DAY,
  never: null,
} as const satisfies Record<string, number | null>;

export function generateInviteCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

/**
 * Entende o que a pessoa colou ou digitou: "k7qm-3xpd", "K7QM 3XPD" ou o link inteiro (".../?convite=K7QM3XPD").
 * Devolve o código limpo, ou null se não tem o formato certo.
 */
export function normalizeInviteCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const text = input.slice(0, 300);
  const fromLink = /[?&]convite=([^&#\s]+)/i.exec(text);
  const code = (fromLink ? fromLink[1] : text).toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === CODE_LENGTH ? code : null;
}

export interface InviteOptions {
  ttlMs: number | null;
  maxUses: number | null;
}

/** Lê as opções de um novo convite. Sem nada informado: vale 7 dias, sem limite de usos. null se algo é inválido. */
export function parseInviteOptions(body: unknown): InviteOptions | null {
  const raw = (body && typeof body === "object" ? body : {}) as { expiresIn?: unknown; maxUses?: unknown };

  const expiresIn = raw.expiresIn ?? "7d";
  if (typeof expiresIn !== "string" || !Object.hasOwn(INVITE_TTL_MS, expiresIn)) return null;
  const ttlMs = INVITE_TTL_MS[expiresIn as keyof typeof INVITE_TTL_MS];

  const maxUses = raw.maxUses ?? null;
  if (maxUses !== null) {
    if (typeof maxUses !== "number" || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > INVITE_LIMITS.maxUsesCap) {
      return null;
    }
  }
  return { ttlMs, maxUses };
}

/** Ainda vale: não venceu e ainda tem usos sobrando. */
export function isInviteUsable(invite: InviteRecord, now: number): boolean {
  return (invite.expiresAt === null || invite.expiresAt > now) && (invite.maxUses === null || invite.uses < invite.maxUses);
}

// ---- Gestão (Comandante e Oficiais) -------------------------------------------------------------------------

export async function createInvite(
  db: DbStore,
  actorId: string,
  groupId: string,
  options: InviteOptions,
  now: number = Date.now()
): Promise<GroupResult<InviteRecord>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "invites.manage");
    if (!found.ok) return found;

    // Aproveita para limpar convites vencidos ou esgotados.
    data.invites = data.invites.filter((i) => isInviteUsable(i, now));
    if (data.invites.filter((i) => i.groupId === groupId).length >= INVITE_LIMITS.activePerGroup) return fail("limit");

    let code = generateInviteCode();
    while (data.invites.some((i) => i.code === code)) code = generateInviteCode();

    const invite: InviteRecord = {
      code,
      groupId,
      createdBy: actorId,
      createdAt: now,
      expiresAt: options.ttlMs === null ? null : now + options.ttlMs,
      maxUses: options.maxUses,
      uses: 0,
    };
    data.invites.push(invite);
    return ok(invite);
  });
}

/** Convites ativos de um grupo, do mais novo para o mais antigo. */
/**
 * Quem pode revogar este convite: o Comandante (qualquer um), ou quem o criou, ou quem tem nível maior que o de quem o criou
 * (se o criador já saiu do grupo ou foi rebaixado, ele conta como nível menor). Um Oficial não revoga convite de outro Oficial.
 */
export function canRevokeInvite(group: GroupRecord, actorId: string, invite: InviteRecord): boolean {
  const actorRole = standingOf(group, actorId);
  if (actorRole?.role === "owner") return true;
  if (invite.createdBy === actorId) return actorRole !== null;
  return outranks(actorRole, standingOf(group, invite.createdBy));
}

/** Convites ativos de um grupo, do mais novo para o mais antigo, cada um dizendo se `actorId` pode revogá-lo. */
export function listInvites(
  db: DbStore,
  actorId: string,
  groupId: string,
  now: number = Date.now()
): GroupResult<(InviteRecord & { canRevoke: boolean })[]> {
  const found = authorizedGroup(db.get().groups, actorId, groupId, "invites.manage");
  if (!found.ok) return found;
  const { group } = found.value;

  return ok(
    db
      .get()
      .invites.filter((i) => i.groupId === groupId && isInviteUsable(i, now))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((i) => ({ ...i, canRevoke: canRevokeInvite(group, actorId, i) }))
  );
}

export async function revokeInvite(db: DbStore, actorId: string, groupId: string, code: string, now: number = Date.now()): Promise<GroupResult<true>> {
  return db.update((data) => {
    const found = authorizedGroup(data.groups, actorId, groupId, "invites.manage");
    if (!found.ok) return found;
    const invite = data.invites.find((i) => i.groupId === groupId && i.code === code);
    if (!invite) return fail("not-found");
    if (!canRevokeInvite(found.value.group, actorId, invite)) return fail("hierarchy");

    // Só vale registrar quando alguém revoga o convite de OUTRA pessoa (revogar o próprio é rotina).
    if (invite.createdBy !== actorId) pushAudit(data, found.value.group, { at: now, action: "invite.revoke", actorId, targetId: invite.createdBy });
    data.invites = data.invites.filter((i) => !(i.groupId === groupId && i.code === code));
    return ok(true as const);
  });
}

// ---- Uso (qualquer pessoa logada, conta ou convidado) -------------------------------------------

/** Procura um convite que ainda vale, com o grupo dele. Usado para mostrar "convite para o grupo X". */
export function findUsableInvite(
  db: DbStore,
  code: string,
  now: number = Date.now()
): { invite: InviteRecord; group: GroupRecord } | null {
  const invite = db.get().invites.find((i) => i.code === code && isInviteUsable(i, now));
  const group = invite && db.get().groups.find((g) => g.id === invite.groupId);
  return invite && group ? { invite, group } : null;
}

/**
 * Entra num grupo com um convite. Quem já é membro não gasta um uso. Convite inexistente, vencido e esgotado
 * dão o mesmo "not-found", para ninguém descobrir códigos testando.
 */
export async function joinWithInvite(
  db: DbStore,
  subjectId: string,
  code: string,
  now: number = Date.now()
): Promise<GroupResult<{ group: GroupRecord; alreadyMember: boolean }>> {
  return db.update((data) => {
    const invite = data.invites.find((i) => i.code === code && isInviteUsable(i, now));
    const group = invite && data.groups.find((g) => g.id === invite.groupId);
    if (!invite || !group) return fail("not-found");

    // Banido não entra, nem com convite válido (e o convite não gasta um uso).
    if (group.bans?.some((b) => b.userId === subjectId)) return fail("banned");
    if (group.memberIds.includes(subjectId)) return ok({ group, alreadyMember: true });
    if (group.memberIds.length >= GROUP_LIMITS.membersPerGroup) return fail("full");

    group.memberIds.push(subjectId);
    recordJoin(group, subjectId, { joinedAt: now, via: "invite", code: invite.code });
    invite.uses += 1;
    return ok({ group, alreadyMember: false });
  });
}
