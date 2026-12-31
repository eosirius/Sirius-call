// "Baixar meus dados": o arquivo traz o que é da pessoa e NUNCA senha, 2FA, tokens nem chaves de push.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { createSession, hashToken } from "../.test-build/auth/sessions.js";
import { createAccountRouter } from "../.test-build/routes/account.js";
import { buildAccountExport } from "../.test-build/auth/accountExport.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e45-"));
const db = await initDatabase(dir);
let T = Date.UTC(2026, 11, 31, 15, 0, 0);
const deps = { db, mailer: { kind: "log", async send() {} }, sms: { kind: "log", async send() {} }, secret: ["teste", "x"].join("-"), now: () => T };
const PASS = "senha-bem-longa-1";

async function call(router, method, p, req) {
  const route = router.routes.find((r) => r.method === method && r.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.setHeader = (k, v) => { res.headers[k] = v; }; let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const me = await registerUser(db, "Estrela", PASS);
const amigo = await registerUser(db, "Cometa", PASS);
const { token } = await createSession(db, { kind: "user", subjectId: me.id, displayName: me.username }, 3600_000, T);
const auth = { kind: "user", subjectId: me.id, displayName: me.username, token };

// dados "sensíveis" na conta, para provar que não vazam
await db.update((d) => {
  const u = d.users.find((x) => x.id === me.id);
  u.totp = { secret: "v1.SEGREDO-2FA-FALSO", enabledAt: T, lastStep: 1, backup: ["HASH-BACKUP-FALSO"] };
  u.pushSubs = [{ endpoint: "https://fcm.googleapis.com/ENDPOINT-FALSO", p256dh: "P256-FALSO", auth: "AUTH-FALSO", createdAt: T }];
  u.nativePush = [{ kind: "fcm", token: "TOKEN-FCM-FALSO", createdAt: T }];
  u.email = "eu@exemplo.com"; u.emailVerifiedAt = T;
  u.notes = { [amigo.id]: "conheci no jogo" };
  u.savedMessages = [{ channelId: "ch:abc", messageId: 7, savedAt: T }];
  d.friendships.push({ id: "f1", a: me.id, b: amigo.id, status: "accepted", requesterId: me.id, createdAt: T - 1000, acceptedAt: T - 500 });
  d.groups.push({ id: "g1", name: "Minha constelação", ownerId: me.id, memberIds: [me.id, amigo.id], channels: [], createdAt: T - 9999, nicknames: { [me.id]: "Estrelinha" } });
  d.groups.push({ id: "g2", name: "Outra", ownerId: amigo.id, memberIds: [amigo.id], channels: [], createdAt: T });
});

const router = createAccountRouter(deps);
const req = (password) => ({ auth, ip: "1.2.3.4", body: { password } });

// senha errada / ausente: 403, nunca 401, e nada é devolvido
let r = await call(router, "POST", "/export", req("errada-errada-1"));
assert.equal(r.statusCode, 403); assert.equal(r.body.data, undefined);
r = await call(router, "POST", "/export", { auth, ip: "1.2.3.4", body: {} });
assert.equal(r.statusCode, 403);
r = await call(router, "POST", "/export", { auth, ip: "1.2.3.4", body: { password: { $ne: 1 } } });
assert.equal(r.statusCode, 403, "senha que não é texto não passa");

// senha certa: o arquivo
r = await call(router, "POST", "/export", req(PASS));
assert.equal(r.statusCode, 200);
assert.match(r.headers["Content-Disposition"], /^attachment; filename="sirius-call-meus-dados-2026-12-31\.json"$/);
const out = r.body;
assert.equal(out.account.username, "Estrela");
assert.equal(out.account.email, "eu@exemplo.com");
assert.equal(out.friends.friends.length, 1); assert.equal(out.friends.friends[0].username, "Cometa");
assert.equal(out.groups.length, 1, "só as constelações em que a pessoa está");
assert.equal(out.groups[0].name, "Minha constelação"); assert.equal(out.groups[0].role, "Comandante"); assert.equal(out.groups[0].nickname, "Estrelinha");
assert.deepEqual(out.privateNotes, [{ username: "Cometa", text: "conheci no jogo" }]);
assert.deepEqual(out.savedMessages, [{ channelId: "ch:abc", messageId: 7, savedAt: T }]);
assert.equal(out.security.twoFactor.enabled, true);
assert.equal(out.security.pushDevices.web, 1); assert.equal(out.security.pushDevices.native, 1);
assert.equal(out.security.activeSessions.length, 1); assert.equal(out.security.activeSessions[0].thisSession, true);

// nada secreto no texto inteiro
const text = JSON.stringify(out);
const user = db.get().users.find((u) => u.id === me.id);
for (const secret of [user.passwordHash, token, hashToken(token), "SEGREDO-2FA-FALSO", "HASH-BACKUP-FALSO", "ENDPOINT-FALSO", "P256-FALSO", "AUTH-FALSO", "TOKEN-FCM-FALSO"]) {
  assert.ok(secret && !text.includes(secret), `não vaza ${String(secret).slice(0, 12)}…`);
}
assert.ok(!/passwordHash|tokenHash|usernameKey/.test(text), "nomes de campos internos não aparecem");

// dados de OUTRA pessoa não entram (a amiga não aparece com e-mail, id de sessão etc.)
const other = buildAccountExport(db.get(), db.get().users.find((u) => u.id === amigo.id), T);
assert.equal(other.groups.length, 2);
assert.equal(other.account.email, null);

// conta de amigo apagada vira "(conta apagada)", sem quebrar
await db.update((d) => { d.users = d.users.filter((u) => u.id !== amigo.id); });
r = await call(router, "POST", "/export", req(PASS));
assert.equal(r.body.friends.friends[0].username, "(conta apagada)");

// limite de tentativas erradas: depois de 10, trava (429)
for (let i = 0; i < 12; i++) r = await call(router, "POST", "/export", req("errada-errada-1"));
assert.equal(r.statusCode, 429);
console.log("routes45 ok");
