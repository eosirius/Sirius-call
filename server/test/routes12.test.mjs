import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
process.env.LIVEKIT_URL = "wss://x.livekit.cloud"; process.env.LIVEKIT_API_KEY = "k"; process.env.LIVEKIT_API_SECRET = "s";
const { initDatabase, getDb } = await import("../.test-build/storage/database.js").then(async (m) => m);
const { tokenRouter } = await import("../.test-build/routes/token.js");
const lk = await import("../.test-build/services/livekit.js");
const { createGroup } = await import("../.test-build/groups/groups.js");
const { registerUser } = await import("../.test-build/auth/accounts.js");
const dir = await mkdtemp(path.join(os.tmpdir(), "e12r-"));
const db = await initDatabase(dir);
async function call(method, p, req) {
  const route = tokenRouter.routes.find((r) => r.method === method && r.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res);
  return new Promise((resolve, reject) => { res.json = (b) => ((res.body = b), resolve(res), res); Promise.resolve(route.handlers[0](req, res, reject)).catch(reject); });
}
const owner = await registerUser(db, "Rosa", "senha-bem-longa-1");
const other = await registerUser(db, "Outro", "senha-bem-longa-1");
const created = await createGroup(db, owner.id, "Braz");
const group = created.value ?? created.group ?? created;
const channel = (group.channels ?? db.get().groups[0].channels)[0];
const auth = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });

// membro do canal: recebe token de tela
let r = await call("POST", "/screen", { auth: auth(owner), body: { room: "ch:" + channel.id } });
assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(r.body.token, "jwt-tela"); assert.equal(r.body.url, "wss://x.livekit.cloud");
const last = lk.tokenCalls.at(-1); assert.equal(last.phoneScreen, true); assert.equal(last.room, "ch:" + channel.id); assert.equal(last.username, "Rosa"); assert.equal(last.subjectId, owner.id);
// quem não é membro: 404 (e nenhum token novo)
const before = lk.tokenCalls.length;
r = await call("POST", "/screen", { auth: auth(other), body: { room: "ch:" + channel.id } });
assert.equal(r.statusCode, 404); assert.equal(lk.tokenCalls.length, before);
// sala rápida (slug limpo) vale; nome torto não
r = await call("POST", "/screen", { auth: auth(other), body: { room: "geral" } }); assert.equal(r.statusCode, 200); assert.equal(lk.tokenCalls.at(-1).room, "geral");
for (const bad of ["Geral Sala!", "", 5, null, "x".repeat(81), "../x"]) { r = await call("POST", "/screen", { auth: auth(other), body: { room: bad } }); assert.equal(r.statusCode, 400, String(bad)); }
// convidado: o nome ganha a etiqueta
r = await call("POST", "/screen", { auth: { kind: "guest", subjectId: "g_1", displayName: "Visita" }, body: { room: "geral" } });
assert.equal(r.statusCode, 200); assert.equal(lk.tokenCalls.at(-1).username, "Visita (convidado)");
// o token normal continua sem phoneScreen
r = await call("POST", "/", { auth: auth(owner), body: { channelId: channel.id } }); assert.equal(r.body.token, "jwt-normal"); assert.ok(!lk.tokenCalls.at(-1).phoneScreen);
console.log("token de tela do app Android: ok");
process.exit(0);
