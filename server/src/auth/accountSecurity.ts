import type { DbStore } from "../storage/database.js";
import type { CodeRecord, PendingContact, UserRecord } from "../storage/types.js";
import { codeMail, codeSms, type CodePurpose } from "../mail/templates.js";
import type { Mailer } from "../mail/mailer.js";
import type { SmsSender } from "../mail/sms.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import { checkNewPassword } from "./passwordRules.js";
import { checkCode, CODE_RESEND_MS, CODE_TTL_MS, isCodeDead, issueCode } from "./codes.js";
import { looksLikeEmail, parseEmail } from "./email.js";
import { looksLikePhone, parsePhone } from "./phone.js";
import { hashToken } from "./sessions.js";

/** Por onde o código vai: e-mail ou celular (SMS). */
export type Channel = "email" | "phone";

export function isChannel(value: unknown): value is Channel {
  return value === "email" || value === "phone";
}

export interface SecurityDeps {
  db: DbStore;
  mailer: Mailer;
  sms: SmsSender;
  /** Segredo do HMAC dos códigos (env.authCodeSecret). */
  secret: string;
  now?: () => number;
}

export interface Fail {
  ok: false;
  status: number;
  error: string;
}
export type Outcome<T extends object = Record<never, never>> = ({ ok: true } & T) | Fail;

const fail = (status: number, error: string): Fail => ({ ok: false, status, error });
const TTL_MINUTES = Math.round(CODE_TTL_MS / 60_000);
const SEND_FAILED = "Não foi possível enviar o código agora. Tente de novo em alguns minutos.";

const clock = (deps: SecurityDeps): number => (deps.now ?? Date.now)();
const userById = (db: DbStore, id: string): UserRecord | undefined => db.get().users.find((u) => u.id === id);

// ---- O que muda de um canal para o outro ----------------------------------------------------------

interface ChannelOps {
  label: string;
  invalid: string;
  taken: string;
  alreadyYours: string;
  parse(input: unknown): string | null;
  value(user: UserRecord): string | null;
  verifiedAt(user: UserRecord): number | null;
  pending(user: UserRecord): PendingContact | null;
  setPending(user: UserRecord, pending: PendingContact | null): void;
  set(user: UserRecord, value: string | null, at: number | null): void;
  /** Alguma outra conta já usa este valor? */
  usedByOther(users: UserRecord[], user: UserRecord, value: string): boolean;
}

const OPS: Record<Channel, ChannelOps> = {
  email: {
    label: "e-mail",
    invalid: "E-mail inválido. Confira o endereço (exemplo: nome@dominio.com).",
    taken: "Este e-mail já está vinculado a outra conta.",
    alreadyYours: "Este já é o seu e-mail de recuperação.",
    parse: parseEmail,
    value: (u) => u.email ?? null,
    verifiedAt: (u) => u.emailVerifiedAt ?? null,
    pending: (u) => u.pendingEmail ?? null,
    setPending: (u, p) => void (u.pendingEmail = p),
    set: (u, value, at) => {
      u.email = value;
      u.emailVerifiedAt = at;
    },
    usedByOther: (users, user, value) => users.some((u) => u.id !== user.id && u.email === value),
  },
  phone: {
    label: "celular",
    invalid: "Celular inválido. Use o DDD e o número (exemplo: 11 98888-7777) ou o formato internacional (+55 11 98888-7777).",
    taken: "Este celular já está vinculado a outra conta.",
    alreadyYours: "Este já é o seu celular de recuperação.",
    parse: parsePhone,
    value: (u) => u.phone ?? null,
    verifiedAt: (u) => u.phoneVerifiedAt ?? null,
    pending: (u) => u.pendingPhone ?? null,
    setPending: (u, p) => void (u.pendingPhone = p),
    set: (u, value, at) => {
      u.phone = value;
      u.phoneVerifiedAt = at;
    },
    usedByOther: (users, user, value) => users.some((u) => u.id !== user.id && u.phone === value),
  },
};

/** O contato confirmado da conta neste canal (ou null). */
function verified(user: UserRecord, channel: Channel): string | null {
  const ops = OPS[channel];
  return ops.value(user) && ops.verifiedAt(user) ? ops.value(user) : null;
}

async function deliver(deps: SecurityDeps, channel: Channel, to: string, purpose: CodePurpose, code: string): Promise<boolean> {
  try {
    if (channel === "email") await deps.mailer.send({ to, ...codeMail(purpose, code, TTL_MINUTES) });
    else await deps.sms.send({ to, text: codeSms(purpose, code, TTL_MINUTES) });
    return true;
  } catch (err) {
    console.error(`Código (${channel}, ${purpose}): falha no envio:`, err instanceof Error ? err.message : err);
    return false;
  }
}

function waitSeconds(record: CodeRecord | null | undefined, now: number): number {
  if (!record) return 0;
  const left = record.sentAt + CODE_RESEND_MS - now;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

/** Mensagem para um código recusado (a mesma para todas as finalidades). */
function codeProblem(check: "wrong" | "expired" | "locked"): string {
  if (check === "expired") return "O código venceu. Peça um novo.";
  if (check === "locked") return "Tentativas demais com este código. Peça um novo.";
  return "Código incorreto.";
}

// ---- Visão geral ----------------------------------------------------------------------------------

/** Tudo o que a aba Conta mostra. */
export interface AccountOverview {
  username: string;
  email: string | null;
  emailVerified: boolean;
  pendingEmail: string | null;
  phone: string | null;
  phoneVerified: boolean;
  pendingPhone: string | null;
  canResetByEmail: boolean;
  canResetBySms: boolean;
  /** Como os códigos saem neste servidor: "log" = só no log do servidor (modo de teste). */
  delivery: { email: Mailer["kind"]; sms: SmsSender["kind"] };
}

export function accountOverview(user: UserRecord, deps: Pick<SecurityDeps, "mailer" | "sms">, now: number): AccountOverview {
  const live = (p: PendingContact | null) => (p && !isCodeDead(p, now) ? p.value : null);
  return {
    username: user.username,
    email: user.email ?? null,
    emailVerified: verified(user, "email") !== null,
    pendingEmail: live(OPS.email.pending(user)),
    phone: user.phone ?? null,
    phoneVerified: verified(user, "phone") !== null,
    pendingPhone: live(OPS.phone.pending(user)),
    canResetByEmail: verified(user, "email") !== null,
    canResetBySms: verified(user, "phone") !== null,
    delivery: { email: deps.mailer.kind, sms: deps.sms.kind },
  };
}

// ---- E-mail ou celular de recuperação -------------------------------------------------------------

/** Começa a vincular (ou trocar) o contato: confere a senha, o formato e a unicidade e manda um código para o endereço ou número novo. */
export async function startContactLink(
  deps: SecurityDeps,
  userId: string,
  channel: Channel,
  valueInput: unknown,
  password: unknown
): Promise<Outcome<{ value: string; ttlMinutes: number }>> {
  const ops = OPS[channel];
  const now = clock(deps);
  const value = ops.parse(valueInput);
  if (!value) return fail(400, ops.invalid);
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  if (typeof password !== "string" || !(await verifyPassword(password, user.passwordHash))) return fail(403, "Senha incorreta.");
  if (ops.value(user) === value) return fail(400, ops.alreadyYours);
  if (ops.usedByOther(deps.db.get().users, user, value)) return fail(409, ops.taken);
  const current = ops.pending(user);
  const wait = current?.value === value ? waitSeconds(current, now) : 0;
  if (wait > 0) return fail(429, `Aguarde ${wait} segundos para pedir outro código.`);

  const { code, record } = issueCode(deps.secret, `${user.id}:${channel}:${value}`, now);
  await deps.db.update(() => ops.setPending(user, { ...record, value }));
  if (!(await deliver(deps, channel, value, "contact", code))) {
    await deps.db.update(() => ops.setPending(user, current));
    return fail(502, SEND_FAILED);
  }
  return { ok: true, value, ttlMinutes: TTL_MINUTES };
}

/** Confere o código recebido e, se estiver certo, grava o contato como confirmado (conferindo a unicidade de novo, na gravação). */
export async function confirmContactLink(deps: SecurityDeps, userId: string, channel: Channel, codeInput: unknown): Promise<Outcome<{ value: string }>> {
  const ops = OPS[channel];
  const now = clock(deps);
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  if (typeof codeInput !== "string") return fail(400, "Digite o código de 6 dígitos.");

  return deps.db.update((data): Outcome<{ value: string }> => {
    const pending = ops.pending(user);
    if (!pending) return fail(400, `Não há ${ops.label} aguardando confirmação. Peça um código.`);
    const check = checkCode(deps.secret, `${user.id}:${channel}:${pending.value}`, pending, codeInput, now);
    if (check !== "ok") {
      if (check === "expired") ops.setPending(user, null);
      return fail(400, codeProblem(check));
    }
    if (ops.usedByOther(data.users, user, pending.value)) {
      ops.setPending(user, null);
      return fail(409, ops.taken);
    }
    ops.set(user, pending.value, now);
    ops.setPending(user, null);
    return { ok: true, value: pending.value };
  });
}

/** Cancela um vínculo que ainda não foi confirmado. */
export async function cancelPendingContact(deps: SecurityDeps, userId: string, channel: Channel): Promise<void> {
  const user = userById(deps.db, userId);
  if (!user || !OPS[channel].pending(user)) return;
  await deps.db.update(() => OPS[channel].setPending(user, null));
}

/** Tira o contato da conta (pede a senha). Sem ele, a conta continua entrando normalmente, mas não recupera a senha por esse canal. */
export async function removeContact(deps: SecurityDeps, userId: string, channel: Channel, password: unknown): Promise<Outcome> {
  const ops = OPS[channel];
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  if (typeof password !== "string" || !(await verifyPassword(password, user.passwordHash))) return fail(403, "Senha incorreta.");
  await deps.db.update(() => {
    ops.set(user, null, null);
    ops.setPending(user, null);
    if (verified(user, "email") === null && verified(user, "phone") === null) user.passwordReset = null;
  });
  return { ok: true };
}

// ---- Trocar a senha -------------------------------------------------------------------------------

/** Grava a senha nova e encerra as sessões (todas, ou todas menos a atual). */
async function applyNewPassword(deps: SecurityDeps, user: UserRecord, newPassword: string, keepTokenHash?: string): Promise<void> {
  const hash = await hashPassword(newPassword);
  const now = clock(deps);
  await deps.db.update((data) => {
    user.passwordHash = hash;
    user.passwordChangedAt = now;
    user.passwordReset = null;
    data.sessions = data.sessions.filter((s) => s.subjectId !== user.id || (keepTokenHash !== undefined && s.tokenHash === keepTokenHash));
  });
}

/** Trocar a senha sabendo a atual. Encerra as outras sessões (o token da atual continua valendo). */
export async function changePassword(
  deps: SecurityDeps,
  userId: string,
  currentToken: string,
  input: { current: unknown; password: unknown; confirm: unknown }
): Promise<Outcome> {
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  if (typeof input.current !== "string" || input.current.length === 0) return fail(400, "Digite a senha atual.");
  const problem = checkNewPassword({ password: input.password, confirm: input.confirm, username: user.username, current: input.current });
  if (problem) return fail(400, problem);
  if (!(await verifyPassword(input.current, user.passwordHash))) return fail(403, "A senha atual está incorreta.");
  await applyNewPassword(deps, user, input.password as string, hashToken(currentToken));
  return { ok: true };
}

/** Gera o código de redefinição, guarda e envia pelo canal. Em caso de falha no envio, devolve o estado anterior. */
async function sendResetCode(deps: SecurityDeps, user: UserRecord, channel: Channel, purpose: CodePurpose, to: string, now: number): Promise<boolean> {
  const { code, record } = issueCode(deps.secret, `${user.id}:reset`, now);
  const previous = user.passwordReset ?? null;
  await deps.db.update(() => {
    user.passwordReset = record;
  });
  if (await deliver(deps, channel, to, purpose, code)) return true;
  await deps.db.update(() => {
    user.passwordReset = previous;
  });
  return false;
}

/** Quem está logado e tem contato confirmado pede um código para trocar a senha sem digitar a atual. */
export async function sendPasswordCode(deps: SecurityDeps, userId: string, channel: Channel): Promise<Outcome<{ ttlMinutes: number }>> {
  const now = clock(deps);
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  const to = verified(user, channel);
  if (!to) return fail(400, `Vincule e confirme um ${OPS[channel].label} antes de usar o código.`);
  const wait = waitSeconds(user.passwordReset, now);
  if (wait > 0) return fail(429, `Aguarde ${wait} segundos para pedir outro código.`);
  if (!(await sendResetCode(deps, user, channel, "password", to, now))) return fail(502, SEND_FAILED);
  return { ok: true, ttlMinutes: TTL_MINUTES };
}

/** Confere o código de redefinição e, estando certo, troca a senha. `keepTokenHash`: sessão a manter (quem já está logado). */
async function redeemResetCode(
  deps: SecurityDeps,
  user: UserRecord,
  input: { code: unknown; password: unknown; confirm: unknown },
  keepTokenHash?: string
): Promise<Outcome> {
  const problem = checkNewPassword({ password: input.password, confirm: input.confirm, username: user.username });
  if (problem) return fail(400, problem);
  if (typeof input.code !== "string") return fail(400, "Digite o código de 6 dígitos.");
  const code = input.code;
  const now = clock(deps);

  const verdict = await deps.db.update((): Outcome<{ salt: string }> => {
    const record = user.passwordReset;
    if (!record) return fail(400, "Código inválido ou vencido. Peça um novo.");
    const check = checkCode(deps.secret, `${user.id}:reset`, record, code, now);
    if (check === "ok") return { ok: true, salt: record.salt };
    if (check === "expired") user.passwordReset = null;
    return fail(400, codeProblem(check));
  });
  if (!verdict.ok) return verdict;

  // Um segundo pedido igual, que chegue agora, não pode usar o mesmo código de novo.
  if (user.passwordReset?.salt !== verdict.salt) return fail(400, "Código inválido ou vencido. Peça um novo.");
  await applyNewPassword(deps, user, input.password as string, keepTokenHash);
  return { ok: true };
}

/** Trocar a senha logado, com o código enviado ao contato confirmado (não pede a senha atual). Mantém a sessão atual. */
export async function changePasswordWithCode(
  deps: SecurityDeps,
  userId: string,
  currentToken: string,
  input: { code: unknown; password: unknown; confirm: unknown }
): Promise<Outcome> {
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  return redeemResetCode(deps, user, input, hashToken(currentToken));
}

// ---- "Esqueci minha senha" (sem login) ------------------------------------------------------------

/** Acha a conta pelo e-mail confirmado, pelo nome de usuário ou pelo celular confirmado. */
export function findAccount(db: DbStore, identifier: unknown): UserRecord | undefined {
  if (typeof identifier !== "string") return undefined;
  const text = identifier.trim();
  if (text.length === 0 || text.length > 254) return undefined;
  const users = db.get().users;
  if (looksLikeEmail(text)) {
    const email = parseEmail(text);
    return email ? users.find((u) => u.email === email && u.emailVerifiedAt) : undefined;
  }
  const byName = users.find((u) => u.usernameKey === text.toLowerCase());
  if (byName) return byName;
  if (looksLikePhone(text)) {
    const phone = parsePhone(text);
    return phone ? users.find((u) => u.phone === phone && u.phoneVerifiedAt) : undefined;
  }
  return undefined;
}

export type ForgotResult = "sent" | "no-contact";

/**
 * Pede o código pelo canal escolhido. "no-contact": a conta existe mas não tem aquele canal confirmado.
 * Para um nome, e-mail ou celular que não existe, a resposta é a mesma de "sent" (não diz o que está cadastrado);
 * o pedido repetido dentro de 1 minuto também.
 */
export async function requestPasswordReset(
  deps: SecurityDeps,
  identifier: unknown,
  channel: Channel
): Promise<Outcome<{ result: ForgotResult; ttlMinutes: number }>> {
  const now = clock(deps);
  const ok = (result: ForgotResult): Outcome<{ result: ForgotResult; ttlMinutes: number }> => ({ ok: true, result, ttlMinutes: TTL_MINUTES });
  const user = findAccount(deps.db, identifier);
  if (!user) return ok("sent");
  const to = verified(user, channel);
  if (!to) return ok("no-contact");
  if (waitSeconds(user.passwordReset, now) > 0) return ok("sent");
  if (!(await sendResetCode(deps, user, channel, "reset", to, now))) return fail(502, SEND_FAILED);
  return ok("sent");
}

/** Conclui a redefinição sem login: código certo + senha nova (duas vezes). Encerra todas as sessões da conta. */
export async function resetForgottenPassword(
  deps: SecurityDeps,
  identifier: unknown,
  input: { code: unknown; password: unknown; confirm: unknown }
): Promise<Outcome> {
  const user = findAccount(deps.db, identifier);
  // Mesma resposta para conta inexistente e para código errado: não dá para descobrir quem tem conta por aqui.
  if (!user) {
    const problem = checkNewPassword({ password: input.password, confirm: input.confirm, username: "" });
    return fail(400, problem ?? "Código inválido ou vencido. Peça um novo.");
  }
  return redeemResetCode(deps, user, input);
}

// ---- Faxina ---------------------------------------------------------------------------------------

/** Apaga códigos vencidos ou travados (ao iniciar e a cada hora). Devolve quantos saíram. */
export async function pruneAuthCodes(db: DbStore, now: number = Date.now()): Promise<number> {
  const dead = (r: CodeRecord | null | undefined): boolean => Boolean(r && isCodeDead(r, now));
  const stale = db.get().users.filter((u) => dead(u.pendingEmail) || dead(u.pendingPhone) || dead(u.passwordReset));
  if (stale.length === 0) return 0;
  await db.update(() => {
    for (const user of stale) {
      if (dead(user.pendingEmail)) user.pendingEmail = null;
      if (dead(user.pendingPhone)) user.pendingPhone = null;
      if (dead(user.passwordReset)) user.passwordReset = null;
    }
  });
  return stale.length;
}
