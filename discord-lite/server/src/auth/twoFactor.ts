import type { DbStore } from "../storage/database.js";
import type { TotpRecord, UserRecord } from "../storage/types.js";
import { verifyPassword } from "./passwords.js";
import type { Outcome } from "./accountSecurity.js";
import {
  BACKUP_COUNT,
  groupSecret,
  hashBackup,
  newBackupCodes,
  newTotpSecret,
  normalizeBackup,
  openSecret,
  otpauthUrl,
  sealSecret,
  verifyTotp,
} from "./totp.js";

export interface TwoFactorDeps {
  db: DbStore;
  /** Chave que cifra os segredos em repouso (env TWO_FACTOR_KEY). Sem ela os segredos ficam sem cifra (veja sealSecret). */
  key?: string;
  now?: () => number;
}

const clock = (deps: TwoFactorDeps): number => (deps.now ?? Date.now)();
const fail = (status: number, error: string) => ({ ok: false as const, status, error });
const userById = (db: DbStore, id: string): UserRecord | undefined => db.get().users.find((u) => u.id === id);

export const isTwoFactorOn = (user: UserRecord): boolean => !!user.totp?.enabledAt;

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: number | null;
  backupLeft: number;
}

export function twoFactorStatus(user: UserRecord): TwoFactorStatus {
  const on = isTwoFactorOn(user);
  return { enabled: on, enabledAt: on ? (user.totp?.enabledAt ?? null) : null, backupLeft: on ? (user.totp?.backup.length ?? 0) : 0 };
}

/**
 * Começa a ligar a verificação em duas etapas: confere a senha e cria um segredo novo (ainda não vale para entrar).
 * Devolve o segredo para a pessoa colocar no app autenticador. Repetir antes de confirmar troca o segredo.
 */
export async function startTwoFactor(
  deps: TwoFactorDeps,
  userId: string,
  password: unknown
): Promise<Outcome<{ secret: string; secretGrouped: string; otpauth: string }>> {
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  if (typeof password !== "string" || password.length === 0) return fail(400, "Digite a sua senha.");
  if (isTwoFactorOn(user)) return fail(409, "A verificação em duas etapas já está ligada.");
  if (!(await verifyPassword(password, user.passwordHash))) return fail(403, "A senha está incorreta.");
  const secret = newTotpSecret();
  await deps.db.update(() => {
    user.totp = { secret: sealSecret(secret, deps.key), enabledAt: null, lastStep: 0, backup: [] };
  });
  return { ok: true, secret, secretGrouped: groupSecret(secret), otpauth: otpauthUrl(secret, user.username) };
}

/** Termina de ligar: a pessoa digita o código que o app mostra. Só então vale, e só então saem os códigos de backup. */
export async function confirmTwoFactor(deps: TwoFactorDeps, userId: string, code: unknown): Promise<Outcome<{ backupCodes: string[] }>> {
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  const totp = user.totp;
  if (!totp) return fail(400, "Comece pela etapa de gerar o segredo.");
  if (totp.enabledAt) return fail(409, "A verificação em duas etapas já está ligada.");
  const secret = openSecret(totp.secret, deps.key);
  if (!secret || typeof code !== "string") return fail(400, "Código incorreto. Confira o código no app e tente de novo.");
  const step = verifyTotp(secret, code, clock(deps), 0);
  if (step === null) return fail(400, "Código incorreto. Confira o código no app e tente de novo.");
  const backupCodes = newBackupCodes();
  const now = clock(deps);
  await deps.db.update(() => {
    user.totp = { secret: totp.secret, enabledAt: now, lastStep: step, backup: backupCodes.map((c) => hashBackup(user.id, normalizeBackup(c)!)) };
  });
  return { ok: true, backupCodes };
}

type SecondFactor = "ok" | "wrong";

/**
 * Confere o segundo fator no login ou numa ação sensível: o código de 6 dígitos do app ou um código de backup
 * (que se gasta). Quem chama já conferiu a senha. Códigos já usados e passos antigos não valem.
 */
export async function useSecondFactor(deps: TwoFactorDeps, user: UserRecord, input: unknown): Promise<SecondFactor> {
  const totp = user.totp;
  if (!totp?.enabledAt || typeof input !== "string" || input.length > 40) return "wrong";
  const secret = openSecret(totp.secret, deps.key);
  const step = secret ? verifyTotp(secret, input, clock(deps), totp.lastStep) : null;
  if (step !== null) {
    await deps.db.update(() => {
      totp.lastStep = step;
    });
    return "ok";
  }
  const backup = normalizeBackup(input);
  if (!backup) return "wrong";
  const hash = hashBackup(user.id, backup);
  if (!totp.backup.includes(hash)) return "wrong";
  await deps.db.update(() => {
    totp.backup = totp.backup.filter((h) => h !== hash);
  });
  return "ok";
}

/** Desligar: precisa da senha e de um código válido (de quem já está com a sessão aberta, mas pode ser um aparelho esquecido). */
export async function disableTwoFactor(deps: TwoFactorDeps, userId: string, password: unknown, code: unknown): Promise<Outcome> {
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  if (!isTwoFactorOn(user)) return fail(409, "A verificação em duas etapas já está desligada.");
  if (typeof password !== "string" || password.length === 0) return fail(400, "Digite a sua senha.");
  if (!(await verifyPassword(password, user.passwordHash))) return fail(403, "A senha está incorreta.");
  if ((await useSecondFactor(deps, user, code)) !== "ok") return fail(403, "Código incorreto.");
  await deps.db.update(() => {
    user.totp = null;
  });
  return { ok: true };
}

/** Gera dez códigos de backup novos (os antigos deixam de valer). Mesma exigência de desligar: senha e código. */
export async function regenerateBackupCodes(deps: TwoFactorDeps, userId: string, password: unknown, code: unknown): Promise<Outcome<{ backupCodes: string[] }>> {
  const user = userById(deps.db, userId);
  if (!user) return fail(404, "Conta não encontrada.");
  if (!isTwoFactorOn(user)) return fail(409, "Ligue a verificação em duas etapas primeiro.");
  if (typeof password !== "string" || password.length === 0) return fail(400, "Digite a sua senha.");
  if (!(await verifyPassword(password, user.passwordHash))) return fail(403, "A senha está incorreta.");
  if ((await useSecondFactor(deps, user, code)) !== "ok") return fail(403, "Código incorreto.");
  const backupCodes = newBackupCodes();
  await deps.db.update(() => {
    const totp = user.totp as TotpRecord;
    totp.backup = backupCodes.slice(0, BACKUP_COUNT).map((c) => hashBackup(user.id, normalizeBackup(c)!));
  });
  return { ok: true, backupCodes };
}
