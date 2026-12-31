// Registro de moderação de uma constelação. Guardado dentro do próprio grupo (`GroupRecord.audit`), só as últimas
// AUDIT_LIMIT entradas, e escrito na MESMA gravação da ação (quem muda o dado chama `pushAudit` dentro do `db.update`),
// então nunca fica um sem o outro.

import type { AuditAction, AuditEntry, Database, GroupRecord } from "../storage/types.js";
import { isGuestId } from "../auth/sessions.js";

/** "Quem" do registro quando foi o AutoMod (não é id de ninguém). */
export const AUTOMOD_ACTOR = "automod";
/** "Quem" do registro quando foi a promoção automática da fila do palco. */
export const STAGE_ACTOR = "stage";
export const AUDIT_LIMIT = 300;
export const AUDIT_PAGE = { default: 50, max: 100 } as const;

/** O nome de alguém para o registro: conta, convidado (pela sessão) ou "Alguém" se já não dá para saber. */
export function displayNameOf(data: Database, id: string): string {
  if (id === AUTOMOD_ACTOR) return "AutoMod";
  if (id === STAGE_ACTOR) return "Palco";
  if (isGuestId(id)) return data.sessions.find((s) => s.subjectId === id)?.displayName ?? "Convidado";
  return data.users.find((u) => u.id === id)?.username ?? "Alguém";
}

export interface AuditInput {
  at: number;
  action: AuditAction;
  actorId: string;
  targetId?: string | null;
  detail?: string | null;
}

/** Acrescenta uma entrada ao grupo (chame dentro de `db.update`). Mantém só as últimas AUDIT_LIMIT. */
export function pushAudit(data: Database, group: GroupRecord, input: AuditInput): void {
  const log = group.audit ?? [];
  const last = log.length > 0 ? log[log.length - 1].id : 0;
  const targetId = input.targetId ?? null;
  log.push({
    id: last + 1,
    at: input.at,
    action: input.action,
    actorId: input.actorId,
    actorName: displayNameOf(data, input.actorId),
    targetId,
    targetName: targetId ? displayNameOf(data, targetId) : null,
    detail: input.detail ?? null,
  });
  group.audit = log.length > AUDIT_LIMIT ? log.slice(log.length - AUDIT_LIMIT) : log;
}

export interface AuditPage {
  /** Do mais novo para o mais antigo. */
  entries: AuditEntry[];
  /** Há entradas mais antigas (peça de novo com `before` = id da última recebida). */
  hasMore: boolean;
}

/** Uma página do registro, do mais novo para o mais antigo. `before`: só entradas com id menor que este. */
export function readAudit(group: GroupRecord, options: { before?: number; limit?: number }): AuditPage {
  const limit = Math.min(AUDIT_PAGE.max, Math.max(1, Math.floor(options.limit ?? AUDIT_PAGE.default)));
  const log = group.audit ?? [];
  const newestFirst: AuditEntry[] = [];
  for (let i = log.length - 1; i >= 0 && newestFirst.length <= limit; i--) {
    if (options.before === undefined || log[i].id < options.before) newestFirst.push(log[i]);
  }
  return { entries: newestFirst.slice(0, limit), hasMore: newestFirst.length > limit };
}
