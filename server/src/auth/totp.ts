import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

// Verificação em duas etapas por app autenticador (TOTP, RFC 6238): 6 dígitos, HMAC-SHA1, passo de 30 s. Só o módulo
// "crypto" do Node: funciona com Google Authenticator, Authy, Microsoft Authenticator, 1Password, etc.

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const TOTP_STEP_SECONDS = 30;
/** Aceita o passo atual e um para trás e um para frente (relógios que não estão certinhos). */
const WINDOW = 1;

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = B32.indexOf(char);
    if (index === -1) throw new Error("base32 inválido");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Um segredo novo (20 bytes, 160 bits) em base32. */
export function newTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** O código de 6 dígitos de um passo (HOTP, RFC 4226). */
export function totpCodeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 1_000_000).padStart(6, "0");
}

export const stepAt = (nowMs: number): number => Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);

/**
 * Confere um código. Devolve o passo em que bateu, ou null. `lastStep`: passos até ele já foram usados (o mesmo código
 * não vale duas vezes, nem um mais antigo).
 */
export function verifyTotp(secret: string, input: string, nowMs: number, lastStep: number): number | null {
  const code = input.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return null;
  const current = stepAt(nowMs);
  const want = Buffer.from(code);
  let hit: number | null = null;
  // Confere todos os passos da janela, sem parar no primeiro (tempo constante).
  for (let step = current - WINDOW; step <= current + WINDOW; step++) {
    const have = Buffer.from(totpCodeAt(secret, step));
    if (timingSafeEqual(have, want) && step > lastStep && hit === null) hit = step;
  }
  return hit;
}

/** O endereço otpauth:// que os apps de autenticação entendem (vira QR code ou é digitado). */
export function otpauthUrl(secret: string, account: string, issuer = "Sirius-call"): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${TOTP_STEP_SECONDS}`;
}

/** O segredo em grupos de 4 letras, mais fácil de digitar no app. */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

// ---- Cifra do segredo em repouso (AES-256-GCM) -----------------------------------------------------

function keyOf(secret: string): Buffer {
  return createHash("sha256").update(`sirius-totp-key:${secret}`).digest();
}

/**
 * Guarda o segredo. Com chave (env TWO_FACTOR_KEY) vai cifrado ("v1..."); sem chave vai como "p1.<segredo>": não prendemos
 * ninguém fora da conta se a chave de outro serviço (LiveKit, por exemplo) for trocada. Dá para ligar a chave depois: os
 * segredos antigos continuam abrindo.
 */
export function sealSecret(plain: string, serverKey?: string): string {
  if (!serverKey) return `p1.${plain}`;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(serverKey), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Devolve o segredo, ou null se o texto foi adulterado ou a chave do servidor mudou. */
export function openSecret(sealed: string, serverKey?: string): string | null {
  if (sealed.startsWith("p1.")) return sealed.slice(3);
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || !body || !serverKey) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyOf(serverKey), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ---- Códigos de backup -----------------------------------------------------------------------------

// Sem letras que se confundem (I, O, 0, 1).
const BACKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const BACKUP_COUNT = 10;

/** Dez códigos de uso único, no formato "XXXXX-XXXXX". */
export function newBackupCodes(): string[] {
  return Array.from({ length: BACKUP_COUNT }, () => {
    let raw = "";
    for (let i = 0; i < 10; i++) raw += BACKUP_ALPHABET[randomInt(BACKUP_ALPHABET.length)];
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

/** Tira espaços e traço e põe em maiúsculas; devolve null se não parece um código de backup. */
export function normalizeBackup(input: string): string | null {
  const raw = input.toUpperCase().replace(/[\s-]/g, "");
  return /^[A-Z0-9]{10}$/.test(raw) ? raw : null;
}

export function hashBackup(userId: string, raw: string): string {
  return createHash("sha256").update(`${userId}:${raw}`).digest("hex");
}
