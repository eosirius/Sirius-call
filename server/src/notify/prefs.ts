import type { DbStore } from "../storage/database.js";
import type { NotifyLevel, NotifyPrefs, QuietHours, UserRecord } from "../storage/types.js";
import { findChannelForMember } from "../groups/groups.js";
import { parseQuiet } from "./quiet.js";

export const DEFAULT_NOTIFY: NotifyPrefs = { dm: "all", groups: {}, channels: {} };

/** Máximo de registros por lista (impede encher o banco com ids inventados). */
export const MAX_NOTIFY_ENTRIES = 200;

export function isLevel(value: unknown): value is NotifyLevel {
  return value === "all" || value === "mentions" || value === "none";
}

export function prefsOf(user: UserRecord | undefined): NotifyPrefs {
  return user?.notify ?? DEFAULT_NOTIFY;
}

/** O nível que vale para uma conversa: o do canal, senão o da constelação, senão "all". Conversa direta: só "none" desliga. */
export function levelFor(prefs: NotifyPrefs, where: { channelId: string; groupId: string | null }): NotifyLevel {
  if (where.groupId === null) return prefs.dm === "none" ? "none" : "all";
  return prefs.channels[where.channelId] ?? prefs.groups[where.groupId] ?? "all";
}

export function shouldNotify(level: NotifyLevel, mentioned: boolean): boolean {
  return level === "all" || (level === "mentions" && mentioned);
}

export interface PrefsPatch {
  dm?: NotifyLevel;
  /** id -> nível; `null` volta ao padrão. */
  groups?: Record<string, NotifyLevel | null>;
  channels?: Record<string, NotifyLevel | null>;
  /** Horário silencioso; `null` desliga. */
  quiet?: QuietHours | null;
}

/**
 * Lê o corpo de um pedido para trocar as preferências. Só valem ids de constelações e canais DESTA pessoa (membro):
 * ids de fora são recusados em vez de guardados. Devolve a mensagem do problema ou o corte validado.
 */
export function parsePatch(db: DbStore, userId: string, body: unknown): PrefsPatch | string {
  if (typeof body !== "object" || body === null) return "Pedido inválido.";
  const input = body as { dm?: unknown; groups?: unknown; channels?: unknown; quiet?: unknown };
  const out: PrefsPatch = {};

  if (input.quiet !== undefined) {
    const quiet = parseQuiet(input.quiet);
    if (typeof quiet === "string") return quiet;
    out.quiet = quiet;
  }

  if (input.dm !== undefined) {
    if (!isLevel(input.dm)) return "Nível inválido para as mensagens diretas.";
    out.dm = input.dm;
  }

  const entries = (value: unknown, label: string): [string, NotifyLevel | null][] | string => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return `Lista de ${label} inválida.`;
    const list = Object.entries(value as Record<string, unknown>);
    if (list.length > 50) return `Mudanças demais de uma vez em ${label}.`;
    const result: [string, NotifyLevel | null][] = [];
    for (const [id, level] of list) {
      if (level !== null && !isLevel(level)) return `Nível inválido em ${label}.`;
      result.push([id, level]);
    }
    return result;
  };

  if (input.groups !== undefined) {
    const list = entries(input.groups, "constelações");
    if (typeof list === "string") return list;
    out.groups = {};
    for (const [id, level] of list) {
      const group = db.get().groups.find((g) => g.id === id && g.memberIds.includes(userId));
      if (!group) return "Você não faz parte de uma das constelações enviadas.";
      out.groups[id] = level;
    }
  }
  if (input.channels !== undefined) {
    const list = entries(input.channels, "canais");
    if (typeof list === "string") return list;
    out.channels = {};
    for (const [id, level] of list) {
      if (!findChannelForMember(db, userId, id)) return "Um dos canais enviados não existe ou não é seu.";
      out.channels[id] = level;
    }
  }
  return out;
}

/** Aplica o corte validado. Mexe só na pessoa; devolve as preferências novas. */
export async function applyPatch(db: DbStore, userId: string, patch: PrefsPatch): Promise<NotifyPrefs | null> {
  const user = db.get().users.find((u) => u.id === userId);
  if (!user) return null;
  const merged = (current: Record<string, NotifyLevel>, change: Record<string, NotifyLevel | null> | undefined): Record<string, NotifyLevel> => {
    const next = { ...current };
    for (const [id, level] of Object.entries(change ?? {})) {
      if (level === null) delete next[id];
      else next[id] = level;
    }
    // Passou do limite: descarta os mais antigos.
    const keys = Object.keys(next);
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_NOTIFY_ENTRIES))) delete next[old];
    return next;
  };
  const before = prefsOf(user);
  const next: NotifyPrefs = {
    dm: patch.dm ?? before.dm,
    groups: merged(before.groups, patch.groups),
    channels: merged(before.channels, patch.channels),
  };
  const quiet = patch.quiet === undefined ? before.quiet : (patch.quiet ?? undefined);
  if (quiet) next.quiet = quiet;
  await db.update(() => {
    user.notify = next;
  });
  return next;
}
