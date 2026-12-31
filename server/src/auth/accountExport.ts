// "Baixar meus dados": uma cópia, em JSON, do que o servidor guarda sobre a conta (transparência / LGPD).
// Só o que é da própria pessoa. NUNCA entram: hash da senha, segredo da 2FA e códigos de reserva, tokens e hashes de sessão,
// chaves de push (endpoints, p256dh, auth, tokens FCM/APNs) e códigos de recuperação em andamento.
// As mensagens que a pessoa escreveu ficam nos canais (não vêm neste arquivo).
import type { DbStore } from "../storage/database.js";
import type { Database, UserRecord } from "../storage/types.js";
import { verifyPassword } from "./passwords.js";
import { hashToken } from "./sessions.js";
import { twoFactorStatus } from "./twoFactor.js";

export const EXPORT_VERSION = 1;

type Named = { username: string; since: number };

export interface AccountExport {
  version: number;
  exportedAt: number;
  note: string;
  account: Record<string, unknown>;
  security: Record<string, unknown>;
  profile: Record<string, unknown>;
  usage: Record<string, unknown>;
  notifications: Record<string, unknown>;
  friends: { friends: Named[]; pendingReceived: Named[]; pendingSent: Named[]; blocked: Named[] };
  groups: { name: string; role: "Comandante" | "Oficial" | "Tripulante"; nickname: string | null; joinedAt: number | null; roleNames: string[] }[];
  privateNotes: { username: string; text: string }[];
  savedMessages: { channelId: string; messageId: number; savedAt: number }[];
}

function nameOf(db: Database, id: string): string {
  return db.users.find((u) => u.id === id)?.username ?? "(conta apagada)";
}

/** Monta o arquivo a partir do banco (sem conferir senha: quem chama já conferiu). */
export function buildAccountExport(db: Database, user: UserRecord, now: number, sessionTokenHash?: string): AccountExport {
  const id = user.id;
  const friends = db.friendships.filter((f) => f.a === id || f.b === id);
  const other = (f: { a: string; b: string }) => (f.a === id ? f.b : f.a);
  const sessions = db.sessions.filter((s) => s.subjectId === id);
  return {
    version: EXPORT_VERSION,
    exportedAt: now,
    note: "Cópia dos dados da sua conta no Sirius-call. Não inclui senha, chaves de segurança nem as mensagens que você escreveu (elas ficam nos canais).",
    account: {
      id,
      username: user.username,
      createdAt: user.createdAt,
      usernameChangedAt: user.nameChangedAt ?? null,
      passwordChangedAt: user.passwordChangedAt ?? null,
      email: user.email ?? null,
      emailVerifiedAt: user.emailVerifiedAt ?? null,
      phone: user.phone ?? null,
      phoneVerifiedAt: user.phoneVerifiedAt ?? null,
    },
    security: {
      twoFactor: twoFactorStatus(user),
      activeSessions: sessions.map((s) => ({
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        lastSeenAt: s.lastSeenAt ?? null,
        device: s.userAgent ?? null,
        thisSession: sessionTokenHash !== undefined && s.tokenHash === sessionTokenHash,
      })),
      pushDevices: { web: user.pushSubs?.length ?? 0, native: user.nativePush?.length ?? 0 },
    },
    profile: {
      avatar: user.avatar ?? null,
      banner: user.banner ?? null,
      frame: user.frame ?? null,
      badge: user.badge ?? null,
      hasBannerPhoto: !!user.bannerPhoto,
      bio: user.bio ?? null,
      birthday: user.birthday ?? null,
      presence: user.presence ?? "online",
      customStatus: user.customStatus ?? null,
    },
    usage: { stats: user.stats ?? null, achievements: user.achievements ?? {} },
    notifications: { levels: user.notify ?? null },
    friends: {
      friends: friends.filter((f) => f.status === "accepted").map((f) => ({ username: nameOf(db, other(f)), since: f.acceptedAt ?? f.createdAt })),
      pendingReceived: friends.filter((f) => f.status === "pending" && f.requesterId !== id).map((f) => ({ username: nameOf(db, other(f)), since: f.createdAt })),
      pendingSent: friends.filter((f) => f.status === "pending" && f.requesterId === id).map((f) => ({ username: nameOf(db, other(f)), since: f.createdAt })),
      blocked: db.blocks.filter((b) => b.blockerId === id).map((b) => ({ username: nameOf(db, b.blockedId), since: b.createdAt })),
    },
    groups: db.groups
      .filter((g) => g.memberIds.includes(id))
      .map((g) => ({
        name: g.name,
        role: g.ownerId === id ? ("Comandante" as const) : g.moderatorIds?.includes(id) ? ("Oficial" as const) : ("Tripulante" as const),
        nickname: g.nicknames?.[id] ?? null,
        joinedAt: g.memberInfo?.[id]?.joinedAt ?? (g.ownerId === id && !g.memberInfo?.[id] ? g.createdAt : null),
        roleNames: (g.roleAssignments?.[id] ?? []).map((rid) => g.roles?.find((r) => r.id === rid)?.name).filter((n): n is string => typeof n === "string"),
      })),
    privateNotes: Object.entries(user.notes ?? {}).map(([uid, text]) => ({ username: nameOf(db, uid), text })),
    savedMessages: (user.savedMessages ?? []).map((s) => ({ channelId: s.channelId, messageId: s.messageId, savedAt: s.savedAt })),
  };
}

export type ExportOutcome = { ok: true; data: AccountExport } | { ok: false; status: number; error: string };

/** Confere a senha e devolve o arquivo. */
export async function exportAccount(db: DbStore, userId: string, password: unknown, token: string, now: number = Date.now()): Promise<ExportOutcome> {
  const user = db.get().users.find((u) => u.id === userId);
  if (!user) return { ok: false, status: 404, error: "Conta não encontrada." };
  if (typeof password !== "string" || !(await verifyPassword(password, user.passwordHash))) return { ok: false, status: 403, error: "Senha incorreta." };
  return { ok: true, data: buildAccountExport(db.get(), user, now, hashToken(token)) };
}
