import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { createSession, findSession, hashToken } from "../.test-build/auth/sessions.js";
import { clearLoginLimit, createAuthRouter, maskIp } from "../.test-build/routes/auth.js";
import { createAccountRouter } from "../.test-build/routes/account.js";
import { base32Decode, base32Encode, totpCodeAt, stepAt, sealSecret, openSecret, normalizeBackup } from "../.test-build/auth/totp.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e19-"));
const db = await initDatabase(dir);
const mailer = { kind: "log", async send() {} };
const sms = { kind: "log", async send() {} };
const KEY = "uma-chave-de-teste-com-16+";

async function call(router, method, p, req) {
  const route = router.routes.find((r) => r.method === method && r.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const PASS = "senha-bem-longa-1";

// ================= 1. TOTP contra os vetores do RFC 6238 (segredo "12345678901234567890", SHA-1) =================
const rfcSecret = base32Encode(Buffer.from("12345678901234567890"));
assert.equal(rfcSecret, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
assert.equal(base32Decode(rfcSecret).toString(), "12345678901234567890");
assert.equal(totpCodeAt(rfcSecret, stepAt(59_000)), "287082", "T=59");
assert.equal(totpCodeAt(rfcSecret, stepAt(1111111109_000)), "081804", "T=1111111109");
assert.equal(totpCodeAt(rfcSecret, stepAt(1234567890_000)), "005924", "T=1234567890");
// cifra em repouso
const sealed = sealSecret("ABCDEFGH", KEY);
assert.ok(sealed.startsWith("v1.") && !sealed.includes("ABCDEFGH"));
assert.equal(openSecret(sealed, KEY), "ABCDEFGH");
assert.equal(openSecret(sealed, "outra-chave-completamente"), null, "chave errada não abre");
assert.equal(openSecret(sealed.slice(0, -2) + "xx", KEY), null, "adulterado não abre");
assert.equal(openSecret(sealSecret("ZZZZ"), undefined), "ZZZZ", "sem chave: p1");
assert.equal(normalizeBackup("abcde-fghjk"), "ABCDEFGHJK"); assert.equal(normalizeBackup("123456"), null);
assert.equal(maskIp("187.12.34.56"), "187.12.34.x"); assert.equal(maskIp("::ffff:10.1.2.3"), "10.1.2.x");
assert.equal(maskIp("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2:…"); assert.equal(maskIp(undefined), undefined);

// ================= 2. ligar o 2FA =================
const deps = { db, mailer, sms, secret: "segredo", twoFactorKey: KEY };
const account = createAccountRouter(deps);
const authRouter = createAuthRouter({ twoFactorKey: KEY });
const user = await registerUser(db, "Estrela", PASS);
async function open(u, meta = {}) {
  const { token } = await createSession(db, { kind: "user", subjectId: u.id, displayName: u.username, ...meta }, 3600_000);
  return { kind: "user", subjectId: u.id, displayName: u.username, token };
}
const A = await open(user, { userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/120", ipHint: "187.12.34.x" });

let r = await call(account, "GET", "/", { auth: A });
assert.deepEqual(r.body.twoFactor, { enabled: false, enabledAt: null, backupLeft: 0 });
r = await call(account, "POST", "/2fa/setup", { auth: A, body: { password: "errada-errada" } });
assert.equal(r.statusCode, 403, "senha errada = 403, nunca 401");
r = await call(account, "POST", "/2fa/enable", { auth: A, body: { code: "123456" } });
assert.equal(r.statusCode, 400, "enable antes do setup");
r = await call(account, "POST", "/2fa/setup", { auth: A, body: { password: PASS } });
assert.equal(r.statusCode, 200);
const secret = r.body.secret;
assert.match(secret, /^[A-Z2-7]{32}$/); assert.match(r.body.otpauth, /^otpauth:\/\/totp\/Sirius-call:Estrela\?secret=/);
const stored = db.get().users.find((u) => u.id === user.id).totp;
assert.ok(stored.secret.startsWith("v1.") && !stored.secret.includes(secret), "segredo cifrado no banco");
assert.equal(stored.enabledAt, null);
// ainda não vale: login sem código funciona
r = await call(authRouter, "POST", "/login", { ip: "1.1.1.1", body: { username: "Estrela", password: PASS }, header: () => "Teste/1" });
assert.equal(r.statusCode, 200); assert.ok(r.body.token, "2FA pendente não bloqueia o login");
const nowStep = () => stepAt(Date.now());
r = await call(account, "POST", "/2fa/enable", { auth: A, body: { code: "000000" === totpCodeAt(secret, nowStep()) ? "111111" : "000000" } });
assert.equal(r.statusCode, 400); assert.match(r.body.error, /Código incorreto/);
r = await call(account, "POST", "/2fa/enable", { auth: A, body: { code: totpCodeAt(secret, nowStep()) } });
assert.equal(r.statusCode, 200);
const backups = r.body.backupCodes;
assert.equal(backups.length, 10); assert.ok(backups.every((c) => /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/.test(c)));
assert.equal(new Set(backups).size, 10);
const rec = db.get().users.find((u) => u.id === user.id).totp;
assert.equal(rec.backup.length, 10); assert.ok(rec.backup.every((h) => /^[0-9a-f]{64}$/.test(h)), "só hashes");
assert.ok(!JSON.stringify(rec).includes(backups[0]), "código de backup não fica guardado");
r = await call(account, "GET", "/", { auth: A });
assert.equal(r.body.twoFactor.enabled, true); assert.equal(r.body.twoFactor.backupLeft, 10);
r = await call(account, "POST", "/2fa/setup", { auth: A, body: { password: PASS } });
assert.equal(r.statusCode, 409, "já ligado");
r = await call(account, "POST", "/2fa/enable", { auth: A, body: { code: totpCodeAt(secret, nowStep()) } });
assert.equal(r.statusCode, 409);

// ================= 3. login com 2FA =================
const loginBody = (extra = {}) => ({ ip: "2.2.2.2", header: () => "Teste/2", body: { username: "Estrela", password: PASS, ...extra } });
r = await call(authRouter, "POST", "/login", loginBody());
assert.equal(r.statusCode, 200); assert.deepEqual(r.body, { twoFactorRequired: true }, "pede o código e NÃO dá sessão");
const sessionsBefore = db.get().sessions.length;
r = await call(authRouter, "POST", "/login", loginBody({ password: "senha-errada-123" })); // segredo-falso
assert.equal(r.statusCode, 401, "senha errada continua 401, sem revelar o 2FA");
assert.equal(r.body.twoFactorRequired, undefined);
r = await call(authRouter, "POST", "/login", loginBody({ code: "000000" === totpCodeAt(secret, nowStep() + 1) ? "111111" : "000000" }));
assert.equal(r.statusCode, 401); assert.match(r.body.error, /Código incorreto/);
assert.equal(db.get().sessions.length, sessionsBefore, "nenhuma sessão criada sem o código certo");
// o passo da ligação (já usado) não vale de novo: replay
r = await call(authRouter, "POST", "/login", loginBody({ code: totpCodeAt(secret, nowStep()) }));
const usedStepCode = totpCodeAt(secret, nowStep());
if (r.statusCode === 200) assert.fail("código já usado na ligação não pode entrar de novo");
assert.equal(r.statusCode, 401);
// o próximo passo vale (janela de +1)
const nextCode = totpCodeAt(secret, nowStep() + 1);
r = await call(authRouter, "POST", "/login", loginBody({ code: nextCode }));
assert.equal(r.statusCode, 200); assert.ok(r.body.token);
// e uma vez usado, não repete
r = await call(authRouter, "POST", "/login", loginBody({ code: nextCode }));
assert.equal(r.statusCode, 401, "replay do mesmo código");
// código de backup: uso único, aceita minúsculas e sem traço
r = await call(authRouter, "POST", "/login", loginBody({ code: backups[0].toLowerCase().replace("-", " ") }));
assert.equal(r.statusCode, 200, "backup funciona");
r = await call(authRouter, "POST", "/login", loginBody({ code: backups[0] }));
assert.equal(r.statusCode, 401, "backup só vale uma vez");
r = await call(account, "GET", "/", { auth: A });
assert.equal(r.body.twoFactor.backupLeft, 9);
// sessão criada pelo login guarda de onde veio
const viaLogin = db.get().sessions.filter((s) => s.userAgent === "Teste/2");
assert.ok(viaLogin.length >= 2); assert.equal(viaLogin[0].ipHint, "2.2.2.x");

// limite de tentativas: tentar códigos errados esbarra no 429 (a conta, 10 por 15 min)
let blocked = false;
for (let i = 0; i < 20 && !blocked; i++) {
  const x = await call(authRouter, "POST", "/login", { ip: `3.3.3.${i}`, header: () => "x", body: { username: "Estrela", password: PASS, code: "999999" } });
  if (x.statusCode === 429) blocked = true;
}
assert.ok(blocked, "adivinhar códigos é barrado");

// ================= 4. desligar e novos códigos de backup =================
const account2 = createAccountRouter(deps); // limites novos
r = await call(account2, "POST", "/2fa/backup-codes", { auth: A, body: { password: "errada-errada", code: backups[1] } });
assert.equal(r.statusCode, 403);
r = await call(account2, "POST", "/2fa/backup-codes", { auth: A, body: { password: PASS, code: "000000" } });
assert.equal(r.statusCode, 403); assert.match(r.body.error, /Código incorreto/);
r = await call(account2, "POST", "/2fa/backup-codes", { auth: A, body: { password: PASS, code: backups[1] } });
assert.equal(r.statusCode, 200); assert.equal(r.body.backupCodes.length, 10);
const fresh = r.body.backupCodes;
assert.equal(db.get().users.find((u) => u.id === user.id).totp.backup.length, 10, "os antigos foram trocados");
r = await call(account2, "POST", "/2fa/disable", { auth: A, body: { password: PASS, code: backups[2] } });
assert.equal(r.statusCode, 403, "backup antigo não vale mais");
r = await call(account2, "POST", "/2fa/disable", { auth: A, body: { password: "errada-errada", code: fresh[0] } });
assert.equal(r.statusCode, 403);
r = await call(account2, "POST", "/2fa/disable", { auth: A, body: { password: PASS, code: fresh[0] } });
assert.equal(r.statusCode, 200);
assert.equal(db.get().users.find((u) => u.id === user.id).totp, null);
clearLoginLimit("estrela"); // o teste de tentativas acima travou a conta de propósito
const authRouter2 = createAuthRouter({ twoFactorKey: KEY });
r = await call(authRouter2, "POST", "/login", { ip: "4.4.4.4", header: () => "y", body: { username: "Estrela", password: PASS } });
assert.equal(r.statusCode, 200); assert.ok(r.body.token, "sem 2FA entra só com a senha");
r = await call(account2, "POST", "/2fa/disable", { auth: A, body: { password: PASS, code: "123456" } });
assert.equal(r.statusCode, 409);

// sem chave no servidor também funciona (p1) e abre depois com chave
{
  const noKey = createAccountRouter({ db, mailer, sms, secret: "segredo" });
  const u2 = await registerUser(db, "SemChave", PASS); const B = await open(u2);
  let x = await call(noKey, "POST", "/2fa/setup", { auth: B, body: { password: PASS } });
  assert.ok(db.get().users.find((u) => u.id === u2.id).totp.secret.startsWith("p1."));
  x = await call(noKey, "POST", "/2fa/enable", { auth: B, body: { code: totpCodeAt(x.body.secret, nowStep()) } });
  assert.equal(x.statusCode, 200);
}

// ================= 5. sessões ativas =================
{
  const acc = createAccountRouter(deps);
  const u = await registerUser(db, "Sessoes", PASS);
  const other = await registerUser(db, "Outra", PASS);
  const S1 = await open(u, { userAgent: "Android 14 Chrome", ipHint: "10.0.0.x" });
  const S2 = await open(u, { userAgent: "Firefox Linux", ipHint: "10.0.1.x" });
  const O = await open(other, { userAgent: "Safari" });
  let x = await call(acc, "GET", "/sessions", { auth: S1 });
  assert.equal(x.body.sessions.length, 2);
  assert.equal(x.body.sessions[0].current, true, "a atual vem primeiro");
  assert.equal(x.body.sessions[0].userAgent, "Android 14 Chrome");
  assert.ok(x.body.sessions.every((s) => /^[0-9a-f]{16}$/.test(s.id)));
  assert.ok(!JSON.stringify(x.body).includes(hashToken(S1.token)), "o hash do token não vaza");
  const ids = x.body.sessions.map((s) => s.id);
  const mine = x.body.sessions.find((s) => s.current).id; const second = ids.find((id) => id !== mine);
  x = await call(acc, "DELETE", "/sessions/:id", { auth: S1, params: { id: mine } });
  assert.equal(x.statusCode, 400, "não encerra a atual por aqui");
  x = await call(acc, "DELETE", "/sessions/:id", { auth: S1, params: { id: "0000000000000000" } });
  assert.equal(x.statusCode, 404);
  // a sessão de OUTRA pessoa não pode ser encerrada pelo id
  const otherId = (await call(acc, "GET", "/sessions", { auth: O })).body.sessions[0].id;
  x = await call(acc, "DELETE", "/sessions/:id", { auth: S1, params: { id: otherId } });
  assert.equal(x.statusCode, 404); assert.ok(findSession(db, O.token), "a outra pessoa continua logada");
  x = await call(acc, "DELETE", "/sessions/:id", { auth: S1, params: { id: second } });
  assert.equal(x.statusCode, 200); assert.equal(findSession(db, S2.token), null, "encerrada");
  assert.ok(findSession(db, S1.token), "a atual segue valendo");
  const S3 = await open(u); const S4 = await open(u);
  x = await call(acc, "POST", "/sessions/revoke-others", { auth: S1 });
  assert.equal(x.body.revoked, 2); assert.equal(findSession(db, S3.token), null); assert.equal(findSession(db, S4.token), null);
  assert.ok(findSession(db, S1.token)); assert.ok(findSession(db, O.token), "de outra conta não mexe");
  // convidado não aparece na lista de ninguém
  assert.equal((await call(acc, "GET", "/sessions", { auth: S1 })).body.sessions.length, 1);
}
console.log("routes19 ok");
