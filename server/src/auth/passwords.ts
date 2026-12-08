import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Parâmetros do scrypt. Ficam gravados dentro de cada hash, então dá para aumentar o custo no futuro
// sem invalidar as senhas já cadastradas.
const N = 16384; // custo de CPU/memória (precisa ser potência de 2)
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

// Limites aceitos ao ler um hash gravado, para um arquivo adulterado não travar o servidor.
const MAX_N = 32768;
const MAX_R = 8;
const MAX_P = 2;
const MAX_MEMORY = 64 * 1024 * 1024;

function deriveKey(password: string, salt: Buffer, keyLength: number, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // normalize: "é" digitado de jeitos diferentes gera sempre o mesmo hash
    scrypt(password.normalize("NFKC"), salt, keyLength, { N: n, r, p, maxmem: MAX_MEMORY }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

/** Gera o hash de uma senha: "scrypt$N$r$p$salt$hash" (salt e hash em base64). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(password, salt, KEY_LENGTH, N, R, P);
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

/** Confere uma senha contra um hash gravado. Devolve false para qualquer hash malformado. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const paramsOk =
    Number.isInteger(n) && n >= 2 && n <= MAX_N && (n & (n - 1)) === 0 &&
    Number.isInteger(r) && r >= 1 && r <= MAX_R &&
    Number.isInteger(p) && p >= 1 && p <= MAX_P;
  if (!paramsOk) return false;

  const salt = Buffer.from(parts[4], "base64");
  const expected = Buffer.from(parts[5], "base64");
  if (salt.length === 0 || expected.length === 0) return false;

  try {
    const actual = await deriveKey(password, salt, expected.length, n, r, p);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
