import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { friendsRouter } from "../.test-build/routes/friends.js";
import { chatRouter } from "../.test-build/routes/chat.js";
import { getChatHub } from "../.test-build/chat/hub.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { dmChannelId } from "../.test-build/friends/dm.js";
import { setRooms } from "../.test-build/services/livekit.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e6r-"));
const db = await initDatabase(dir);
setMessageStore(await openFileMessageStore(dir));
const ana = await registerUser(db, "Ana", "senha-bem-longa-1");
const bia = await registerUser(db, "Bia", "senha-bem-longa-1");
const caio = await registerUser(db, "Caio", "senha-bem-longa-1");
const A = { kind: "user", subjectId: ana.id, displayName: "Ana" };
const B = { kind: "user", subjectId: bia.id, displayName: "Bia" };
const C = { kind: "user", subjectId: caio.id, displayName: "Caio" };

const routeIn = (router, m, p) => router.routes.find((r) => r.method === m && r.path === p);
function fakeRes() { const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); return res; }
async function call(router, m, p, req) {
  const route = routeIn(router, m, p); assert.ok(route, `${m} ${p} existe`);
  const res = fakeRes(); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    res.end = (b) => ((res.body = b), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const F = (m, p, auth, extra = {}) => call(friendsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra });

// eventos de tempo real: um "app aberto" de cada
const events = [];
const hub = getChatHub();
for (const who of [ana, bia, caio]) hub.add({ subjectId: who.id, res: { write: (t) => events.push([who.username, t]), end() {} } });
const seen = (name, event) => events.filter(([n, t]) => n === name && t.startsWith(`event: ${event}`)).length;

// ---- pedir
let r = await F("POST", "/requests", A, { body: { username: "ninguem" } });
assert.equal(r.statusCode, 404);
r = await F("POST", "/requests", A, { body: { username: "!!" } }); assert.equal(r.statusCode, 404, "nome inválido");
r = await F("POST", "/requests", A, { body: {} }); assert.equal(r.statusCode, 404);
r = await F("POST", "/requests", A, { body: { username: "ana" } }); assert.equal(r.statusCode, 400, "a si mesmo");
r = await F("POST", "/requests", A, { body: { userId: bia.id } }); assert.equal(r.statusCode, 404, "pela tripulação só no mesmo grupo");
await db.update((d) => { d.groups.push({ id: "grp_1", name: "G", ownerId: ana.id, memberIds: [ana.id, bia.id], channels: [{ id: "chn_1", name: "Geral", createdAt: 1 }], createdAt: 1 }); });
r = await F("POST", "/requests", A, { body: { userId: bia.id } });
assert.equal(r.statusCode, 201); assert.deepEqual(r.body, { state: "pending" });
assert.ok(seen("Bia", "friends") >= 1 && seen("Ana", "friends") >= 1, "os dois são avisados");
r = await F("POST", "/requests", A, { body: { username: "BIA" } }); assert.equal(r.statusCode, 409, "já enviado");
r = await F("GET", "/", B);
assert.deepEqual(r.body.incoming.map((x) => x.name), ["Ana"]); assert.equal(r.body.attention, 1); assert.deepEqual(r.body.friends, []);
r = await F("GET", "/", A); assert.deepEqual(r.body.outgoing.map((x) => x.name), ["Bia"]);

// ---- aceitar
r = await F("POST", "/:userId/accept", A, { params: { userId: bia.id } }); assert.equal(r.statusCode, 404, "quem pediu não aceita");
r = await F("POST", "/:userId/accept", B, { params: { userId: "lixo" } }); assert.equal(r.statusCode, 404, "id inválido");
const before = seen("Ana", "friends");
r = await F("POST", "/:userId/accept", B, { params: { userId: ana.id } }); assert.equal(r.statusCode, 200);
assert.ok(seen("Ana", "friends") > before);
setRooms([{ name: "ch:chn_1", participants: [{ identity: `${bia.id}.abcd` }] }]);
r = await F("GET", "/", A);
assert.equal(r.body.friends.length, 1);
const bf = r.body.friends[0];
assert.deepEqual([bf.name, bf.status, bf.call.kind, bf.call.channelName], ["Bia", "in-call", "channel", "Geral"]);
assert.equal(bf.dm.channelId, dmChannelId(ana.id, bia.id));
setRooms([]);

// ---- mensagem direta pelas rotas do chat
const dm = dmChannelId(ana.id, bia.id);
events.length = 0;
r = await call(chatRouter, "POST", "/:channelId/messages", { auth: A, params: { channelId: dm }, body: { body: "Oi, Bia" } });
assert.equal(r.statusCode, 201); assert.equal(r.body.message.channelId, dm);
assert.equal(seen("Ana", "message"), 1); assert.equal(seen("Bia", "message"), 1); assert.equal(seen("Caio", "message"), 0, "terceiro não recebe");
r = await call(chatRouter, "POST", "/:channelId/messages", { auth: C, params: { channelId: dm }, body: { body: "intruso" } });
assert.equal(r.statusCode, 404);
r = await call(chatRouter, "GET", "/:channelId/messages", { auth: C, params: { channelId: dm }, query: {} });
assert.equal(r.statusCode, 404);
r = await call(chatRouter, "GET", "/:channelId/messages", { auth: B, params: { channelId: dm }, query: {} });
assert.equal(r.body.messages.length, 1);
r = await F("GET", "/", B);
assert.equal(r.body.friends[0].dm.unread, 1); assert.equal(r.body.friends[0].dm.lastBody, "Oi, Bia"); assert.equal(r.body.attention, 1);
r = await F("POST", "/:userId/read", B, { params: { userId: ana.id } }); assert.equal(r.statusCode, 200);
r = await F("GET", "/", B); assert.equal(r.body.friends[0].dm.unread, 0); assert.equal(r.body.attention, 0);
r = await F("POST", "/:userId/read", B, { params: { userId: caio.id } }); assert.equal(r.statusCode, 404, "sem amizade");
// apagar a do outro: proibido
const mid = (await call(chatRouter, "GET", "/:channelId/messages", { auth: B, params: { channelId: dm }, query: {} })).body.messages[0].id;
r = await call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: B, params: { channelId: dm, id: String(mid) } }); assert.equal(r.statusCode, 403);
events.length = 0;
r = await call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: A, params: { channelId: dm, id: String(mid) } }); assert.equal(r.statusCode, 200);
assert.equal(seen("Bia", "removed"), 1); assert.equal(seen("Caio", "removed"), 0);

// ---- status
r = await F("PUT", "/status", A, { body: { status: "ausente" } }); assert.equal(r.statusCode, 400);
events.length = 0;
r = await F("PUT", "/status", A, { body: { status: "invisible" } }); assert.deepEqual(r.body, { presence: "invisible", presenceUntil: null });
assert.ok(seen("Bia", "friends") >= 1, "amigos são avisados");
r = await F("GET", "/", A); assert.equal(r.body.presence, "invisible");
setRooms([{ name: "x", participants: [{ identity: `${ana.id}.1` }] }]);
r = await F("GET", "/", B); assert.equal(r.body.friends[0].status, "offline", "invisível, mesmo em chamada");
setRooms([]);
await F("PUT", "/status", A, { body: { status: "online" } });

// ---- remover, bloquear, desbloquear
r = await F("DELETE", "/:userId", C, { params: { userId: ana.id } }); assert.equal(r.statusCode, 404);
r = await F("DELETE", "/:userId", A, { params: { userId: bia.id } }); assert.equal(r.statusCode, 200);
r = await call(chatRouter, "POST", "/:channelId/messages", { auth: A, params: { channelId: dm }, body: { body: "ainda?" } }); assert.equal(r.statusCode, 201, "sem amizade, mas na mesma constelação: vira solicitação de mensagem");
await F("POST", "/requests", B, { body: { username: "Ana" } });
r = await F("POST", "/:userId/block", A, { params: { userId: bia.id } }); assert.equal(r.statusCode, 200);
r = await F("GET", "/", A); assert.deepEqual(r.body.blocked.map((x) => x.name), ["Bia"]); assert.deepEqual(r.body.incoming, []);
r = await F("POST", "/requests", B, { body: { username: "Ana" } }); assert.equal(r.statusCode, 201, "quem foi bloqueado não descobre");
r = await F("GET", "/", A); assert.deepEqual(r.body.incoming, []);
r = await F("POST", "/requests", A, { body: { username: "Bia" } }); assert.equal(r.statusCode, 409);
r = await F("DELETE", "/blocks/:userId", A, { params: { userId: bia.id } }); assert.equal(r.statusCode, 200);
r = await F("DELETE", "/blocks/:userId", A, { params: { userId: bia.id } }); assert.equal(r.statusCode, 404);
r = await F("POST", "/:userId/block", A, { params: { userId: ana.id } }); assert.equal(r.statusCode, 400, "bloquear a si mesmo");

// ---- limite de pedidos por hora (15)
let last;
for (let i = 0; i < 16; i++) last = await F("POST", "/requests", C, { body: { username: "Ana" } });
assert.equal(last.statusCode, 429);

// ---- o servidor só liga as rotas para contas
import { readFileSync } from "node:fs";
const idx = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
assert.match(idx, /app\.use\("\/api\/friends", requireSession, requireAccount, friendsRouter\)/);
console.log("rotas de amigos e DMs: ok");
