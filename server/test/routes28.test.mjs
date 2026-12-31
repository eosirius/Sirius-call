import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { friendsRouter } from "../.test-build/routes/friends.js";
import { getChatHub } from "../.test-build/chat/hub.js";
import { presenceOf, presenceUntilOf, setPresence, visibleMode } from "../.test-build/friends/friends.js";
import { pushNewMessage } from "../.test-build/push/push.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { listMembers } from "../.test-build/groups/members.js";
import { setRooms } from "../.test-build/services/livekit.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e28-"));
const db = await initDatabase(dir);
const ana = await registerUser(db, "Ana", "senha-bem-longa-1");
const bia = await registerUser(db, "Bia", "senha-bem-longa-1");
const A = { kind: "user", subjectId: ana.id, displayName: "Ana" };
const B = { kind: "user", subjectId: bia.id, displayName: "Bia" };
const hub = getChatHub();
for (const who of [ana, bia]) hub.add({ subjectId: who.id, res: { write() {}, end() {} } });

async function call(m, p, req) {
  const route = friendsRouter.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p}`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => { res.json = (b) => ((res.body = b), resolve(res), res); const next = (e) => { if (e) return reject(e); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); }; next(); });
}
const F = (m, p, auth, body = {}, params = {}) => call(m, p, { auth, body, params, query: {} });

// amigos
await F("POST", "/requests", A, { username: "Bia" }); await F("POST", "/:userId/accept", B, {}, { userId: ana.id });
const bSees = async () => (await F("GET", "/", B)).body.friends[0].status;
const aSelf = async () => (await F("GET", "/", A)).body;

// ---- validação
let r = await F("PUT", "/status", A, { status: "ausente" }); assert.equal(r.statusCode, 400);
r = await F("PUT", "/status", A, { status: "dnd", minutes: 0 }); assert.equal(r.statusCode, 400, "duração zero");
r = await F("PUT", "/status", A, { status: "dnd", minutes: 1.5 }); assert.equal(r.statusCode, 400, "duração fracionada");
r = await F("PUT", "/status", A, { status: "dnd", minutes: 10081 }); assert.equal(r.statusCode, 400, "mais de 7 dias");
r = await F("PUT", "/status", A, { status: "dnd", minutes: "15" }); assert.equal(r.statusCode, 400, "texto não vale");
assert.equal(presenceOf(db, ana.id), "online", "pedido inválido não muda nada");

// ---- os quatro modos, vistos pelo amigo (Ana está com o app aberto)
assert.equal(await bSees(), "online");
r = await F("PUT", "/status", A, { status: "idle" }); assert.deepEqual(r.body, { presence: "idle", presenceUntil: null });
assert.equal(await bSees(), "idle", "Ausente aparece como Ausente");
r = await F("PUT", "/status", A, { status: "dnd" }); assert.equal(r.body.presence, "dnd"); assert.equal(await bSees(), "dnd");
r = await F("PUT", "/status", A, { status: "invisible" }); assert.equal(await bSees(), "offline", "Invisível aparece offline");
setRooms([{ name: "x", participants: [{ identity: `${ana.id}.1` }] }]);
assert.equal(await bSees(), "offline", "invisível mesmo em chamada"); setRooms([]);
r = await F("PUT", "/status", A, { status: "online" }); assert.equal(await bSees(), "online");
assert.deepEqual([visibleMode("online"), visibleMode("idle"), visibleMode("dnd"), visibleMode("invisible")], ["online", "idle", "dnd", "online"]);

// ---- duração: vence sozinha, sem ninguém gravar
const t0 = Date.now();
r = await F("PUT", "/status", A, { status: "dnd", minutes: 15 });
assert.equal(r.body.presence, "dnd"); assert.ok(r.body.presenceUntil >= t0 + 15 * 60_000 && r.body.presenceUntil <= Date.now() + 15 * 60_000);
const until = r.body.presenceUntil;
let me = await aSelf(); assert.equal(me.presence, "dnd"); assert.equal(me.presenceUntil, until);
assert.equal(presenceOf(db, ana.id, until - 1), "dnd"); assert.equal(presenceOf(db, ana.id, until), "online", "venceu");
assert.equal(presenceUntilOf(db, ana.id, until + 5), null);
// "online" nunca guarda duração e apaga a anterior
r = await F("PUT", "/status", A, { status: "online", minutes: 60 }); assert.equal(r.body.presenceUntil, null);
assert.equal(db.get().users.find((u) => u.id === ana.id).presenceUntil, undefined);
// sem `minutes` = até mudar
await F("PUT", "/status", A, { status: "idle", minutes: 60 }); r = await F("PUT", "/status", A, { status: "idle" }); assert.equal(r.body.presenceUntil, null, "trocar sem duração apaga a anterior");
assert.equal(db.get().users.find((u) => u.id === ana.id).presenceUntil, undefined);
r = await F("PUT", "/status", A, { status: "idle", minutes: null }); assert.equal(r.statusCode, 200, "null = sem duração");
// duração vencida vista pelos amigos
await setPresence(db, ana.id, "dnd", 10, 1_000); // venceu em 1970
assert.equal(await bSees(), "online", "modo vencido volta a Disponível na lista do amigo");
me = await aSelf(); assert.equal(me.presence, "online"); assert.equal(me.presenceUntil, null);

// ---- lista de membros da constelação
const g = (await createGroup(db, ana.id, "Nave")).value;
await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); gr.memberIds.push(bia.id); gr.memberInfo[bia.id] = { joinedAt: 1, via: "invite" }; });
const ctx = { isOnline: () => true, rooms: [] };
const statusOf = (viewer, who) => listMembers(db, viewer, g.id, ctx).value.find((m) => m.id === who).status;
await F("PUT", "/status", A, { status: "dnd" }); assert.equal(statusOf(bia.id, ana.id), "dnd"); assert.equal(statusOf(ana.id, ana.id), "dnd", "a própria pessoa também vê o modo dela");
await F("PUT", "/status", A, { status: "idle" }); assert.equal(statusOf(bia.id, ana.id), "idle");
await F("PUT", "/status", A, { status: "invisible" }); assert.equal(statusOf(bia.id, ana.id), "offline");
await F("PUT", "/status", A, { status: "online" }); assert.equal(statusOf(bia.id, ana.id), "online");

// ---- Não perturbar silencia o aviso com o app fechado, até de menção
const bsub = db.get().users.find((u) => u.id === bia.id); bsub.nativePush = [{ kind: "fcm", token: "t".repeat(40), createdAt: 1 }];
const sent = []; const deps = { db, keys: null, isOnline: () => false, sendNative: async (d, p) => (sent.push(p), "ok") };
const ch = g.channels[0].id; const msg = { channelId: ch, authorId: ana.id, authorName: "Ana", body: "oi @Bia", mentions: [{ id: bia.id }] };
await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 1, "Disponível recebe");
await F("PUT", "/status", B, { status: "dnd" }); await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 1, "Não perturbar não recebe nem menção");
await F("PUT", "/status", B, { status: "idle" }); await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 2, "Ausente recebe");
await F("PUT", "/status", B, { status: "dnd", minutes: 5 }); await setPresence(db, bia.id, "dnd", 1, 1); await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 3, "Não perturbar vencido volta a receber");
console.log("routes28 ok");
