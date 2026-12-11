import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { CodeRecord } from "../storage/types.js";

/** Quanto tempo um código vale. */
export const CODE_TTL_MS = 15 * 60 * 1000;
/** Espera mínima entre dois envios de código para a mesma conta. */
export const CODE_RESEND_MS = 60 * 1000;
/** Tentativas erradas permitidas por código. */
export const CODE_MAX_ATTEMPTS = 5;

/** Código numérico de 6 dígitos, sorteado com o gerador seguro do sistema. */
export function newCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

function digest(secret: string, scope: string, salt: string, code: string): string {
  return createHmac("sha256", secret).update(`${scope}\n${salt}\n${code}`).digest("hex");
}

/**
 * Cria um código e o registro para guardar. `scope` amarra o código a quem e a que serve
 * (ex.: "usr_1:reset"): um código de uma conta ou de uma finalidade não vale em outra.
 * O código em si só existe aqui, para ser enviado: o registro guarda só o HMAC dele.
 */
export function issueCode(secret: string, scope: string, now: number): { code: string; record: CodeRecord } {
  const code = newCode();
  const salt = randomBytes(12).toString("hex");
  return {
    code,
    record: { salt, hash: digest(secret, scope, salt, code), expiresAt: now + CODE_TTL_MS, sentAt: now, attempts: 0 },
  };
}

export type CodeCheck = "ok" | "wrong" | "expired" | "locked";

/**
 * Confere um código digitado. Muda o registro: cada erro conta uma tentativa, e depois do limite o código
 * trava (mesmo o certo deixa de valer). Quem chama grava o registro de volta.
 */
export function checkCode(secret: string, scope: string, record: CodeRecord, input: string, now: number): CodeCheck {
  if (now >= record.expiresAt) return "expired";
  if (record.attempts >= CODE_MAX_ATTEMPTS) return "locked";

  const typed = input.replace(/\s+/g, "");
  const expected = Buffer.from(record.hash, "hex");
  const actual = Buffer.from(digest(secret, scope, record.salt, typed), "hex");
  const same = /^\d{6}$/.test(typed) && actual.length === expected.length && timingSafeEqual(actual, expected);
  if (same) return "ok";

  record.attempts += 1;
  return "wrong";
}

/** O código já venceu ou travou: pode ser apagado. */
export function isCodeDead(record: CodeRecord, now: number): boolean {
  return now >= record.expiresAt || record.attempts >= CODE_MAX_ATTEMPTS;
}
