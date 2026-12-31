import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { invitesRouter } from "../.test-build/routes/invites.js";
import { chatRouter } from "../.test-build/routes/chat.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { removed, setRemoveResult } from "../.test-build/services/livekit.js";
import { postMessage } from "../.test-build/chat/chat.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e8r-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, m2, u, v] = [await mk("Olga"), await mk("Mara"), await mk("Milo"), await mk("Ugo"), await mk("Vera")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, M2, U, V] = [acct(o, "Olga"), acct(m1, "Mara"), acct(m2, "Milo"), acct(u, "Ugo"), acct(v, "Vera")];
const GID = "gst_" + "cd".repeat(8);
const GUEST = { kind: "guest", subjectId: GID, displayName: "Visitante" };
await db.update((d) => d.sessions.push({ tokenHash: "h", kind: "guest", subjectId: GID, displayName: "Visitante", createdAt: Date.now(), expiresAt: Date.now() + 1e9 }));

async function call(router, m, p, req, skipSession = false) {
  let route = router.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p} existe`);
  if (skipSession) route = { ...route, handlers: route.handlers.slice(1) };
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const G = (m, p, auth, extra = {}) => call(groupsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra });
const grp = () => db.get().groups[0];

let r = await G("POST", "/", O, { body: { name: "Nave" } }); const gid = r.body.group.id;
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} }); const code = r.body.invite.code;
const join = (who) => call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true);
for (const who of [M1, M2, U, V, GUEST]) assert.equal((await join(who)).statusCode, 200);
for (const t of [m1, m2]) await G("PUT", "/:groupId/members/:userId/role", O, { params: { groupId: gid, userId: t.id }, body: { role: "moderator" } });
const P = (userId) => ({ groupId: gid, userId });

// ---- banir
const B = (who, target) => G("POST", "/:groupId/members/:userId/ban", who, { params: P(target) });
let rr = await B(U, v.id); assert.equal(rr.statusCode, 403);
rr = await B(GUEST, v.id); assert.equal(rr.statusCode, 403, "convidado nem passa pelo requireAccount");
rr = await B(M1, m2.id); assert.equal(rr.statusCode, 403); assert.match(rr.body.error, /igual ou superior/);
rr = await B(M1, m1.id); assert.equal(rr.statusCode, 409);
rr = await B(M1, GID); assert.equal(rr.statusCode, 409); assert.match(rr.body.error, /Convidados/);
rr = await B(V, u.id); assert.equal(rr.statusCode, 403, "Tripulante");
assert.equal(removed.length, 0); assert.equal(grp().bans, undefined);
rr = await B(M1, u.id); assert.equal(rr.statusCode, 200);
assert.equal(removed.length, 1); assert.equal(removed[0][1], u.id, "desconecta da chamada ao banir");
assert.equal(grp().bans.length, 1);
rr = await G("GET", "/", U); assert.deepEqual(rr.body.groups, [], "banido deixa de ver a constelação");
// reentrada por convite: bloqueada, com mensagem clara
rr = await join(U); assert.equal(rr.statusCode, 403); assert.match(rr.body.error, /banido desta constelação/);
assert.equal(db.get().invites[0].uses, 5, "e o convite não gasta uso");
rr = await G("GET", "/", U); assert.deepEqual(rr.body.groups, []);

// ---- lista e desbanir
rr = await G("GET", "/:groupId/bans", V, { params: { groupId: gid } }); assert.equal(rr.statusCode, 403);
rr = await G("GET", "/:groupId/bans", GUEST, { params: { groupId: gid } }); assert.equal(rr.statusCode, 403);
rr = await G("GET", "/:groupId/bans", M2, { params: { groupId: gid } });
assert.equal(rr.statusCode, 200); assert.deepEqual(rr.body.bans.map((b) => [b.userId, b.name, b.bannedByName, b.canUnban]), [[u.id, "Ugo", "Mara", false]]);
assert.equal(JSON.stringify(rr.body).includes("passwordHash"), false);
const UB = (who, target) => G("DELETE", "/:groupId/bans/:userId", who, { params: P(target) });
rr = await UB(M2, u.id); assert.equal(rr.statusCode, 403); assert.match(rr.body.error, /igual ou superior/);
rr = await UB(V, u.id); assert.equal(rr.statusCode, 403);
rr = await UB(M1, v.id); assert.equal(rr.statusCode, 404, "não está banido");
rr = await UB(O, u.id); assert.equal(rr.statusCode, 200);
rr = await UB(O, u.id); assert.equal(rr.statusCode, 404);
rr = await join(U); assert.equal(rr.statusCode, 200, "desbanido entra com convite");

// ---- transferir o comando
const TR = (who, body, gidParam = gid) => G("POST", "/:groupId/transfer", who, { params: { groupId: gidParam }, body });
rr = await TR(O, {}); assert.equal(rr.statusCode, 400);
rr = await TR(O, { userId: 5 }); assert.equal(rr.statusCode, 400);
rr = await TR(O, { userId: "x".repeat(65), confirmName: "Nave" }); assert.equal(rr.statusCode, 400);
rr = await TR(M1, { userId: m2.id, confirmName: "Nave" }); assert.equal(rr.statusCode, 403, "Oficial não");
rr = await TR(V, { userId: u.id, confirmName: "Nave" }); assert.equal(rr.statusCode, 403);
rr = await TR(GUEST, { userId: u.id, confirmName: "Nave" }); assert.equal(rr.statusCode, 403);
rr = await TR(O, { userId: GID, confirmName: "Nave" }); assert.equal(rr.statusCode, 409);
rr = await TR(O, { userId: o.id, confirmName: "Nave" }); assert.equal(rr.statusCode, 409, "a si mesmo");
rr = await TR(O, { userId: "usr_" + "0".repeat(16), confirmName: "Nave" }); assert.equal(rr.statusCode, 404);
rr = await TR(O, { userId: m1.id, confirmName: "nave" }); assert.equal(rr.statusCode, 400); assert.match(rr.body.error, /nome da constelação/);
rr = await TR(O, { userId: m1.id }); assert.equal(rr.statusCode, 400);
assert.equal(grp().ownerId, o.id);
rr = await TR(O, { userId: m1.id, confirmName: "Nave" });
assert.equal(rr.statusCode, 200); assert.deepEqual(rr.body, { ok: true, formerOwnerRole: "moderator" });
rr = await G("GET", "/", M1); assert.deepEqual([rr.body.groups[0].role, rr.body.groups[0].isOwner, rr.body.groups[0].permissions.length], ["owner", true, 25]);
rr = await G("GET", "/", O); assert.deepEqual([rr.body.groups[0].role, rr.body.groups[0].isOwner], ["moderator", false]);
assert.deepEqual(rr.body.groups[0].staff.map((s) => [s.id, s.role]).sort(), [[m1.id, "owner"], [m2.id, "moderator"], [o.id, "moderator"]].sort());
rr = await G("DELETE", "/:groupId", O, { params: { groupId: gid } }); assert.equal(rr.statusCode, 403, "o antigo já não apaga");
rr = await G("POST", "/:groupId/leave", M1, { params: { groupId: gid } }); assert.equal(rr.statusCode, 409); assert.match(rr.body.error, /Transfira o comando/);
rr = await G("POST", "/:groupId/leave", O, { params: { groupId: gid } }); assert.equal(rr.statusCode, 200, "o antigo Comandante pode sair");
await join(O);

// ---- registro
const AU = (who, query = {}) => G("GET", "/:groupId/audit", who, { params: { groupId: gid }, query });
rr = await AU(V); assert.equal(rr.statusCode, 403);
rr = await AU(GUEST); assert.equal(rr.statusCode, 403);
rr = await AU({ kind: "user", subjectId: "usr_" + "9".repeat(16), displayName: "Z" }); assert.equal(rr.statusCode, 404);
rr = await AU(M2);
assert.equal(rr.statusCode, 200);
const acts = rr.body.entries.map((e) => e.action);
assert.deepEqual(acts.slice().reverse(), ["role.set", "role.set", "member.ban", "member.unban", "owner.transfer"], "tudo registrado, do mais antigo para o mais novo (a lista vem invertida)");
assert.equal(rr.body.hasMore, false);
const ban = rr.body.entries.find((e) => e.action === "member.ban"); assert.deepEqual([ban.actorName, ban.targetName, ban.actorId, ban.targetId], ["Mara", "Ugo", m1.id, u.id]);
assert.equal(JSON.stringify(rr.body).includes("tokenHash"), false);
rr = await AU(M1, { limit: "2" }); assert.equal(rr.body.entries.length, 2); assert.equal(rr.body.hasMore, true);
const cursor = rr.body.entries.at(-1).id;
rr = await AU(M1, { limit: "2", before: String(cursor) }); assert.deepEqual(rr.body.entries.map((e) => e.id), [cursor - 1, cursor - 2]);
rr = await AU(M1, { limit: "abc", before: "-1" }); assert.equal(rr.statusCode, 200, "parâmetros inválidos são ignorados");
assert.equal(rr.body.entries.length, 5);
// tirar da chamada só registra quando funcionou
const before = grp().audit.length;
setRemoveResult({ removed: 0, failed: false });
await G("POST", "/:groupId/members/:userId/disconnect", M1, { params: P(v.id) });
assert.equal(grp().audit.length, before, "sem ninguém em chamada: nada registrado");
setRemoveResult({ removed: 0, failed: true });
await G("POST", "/:groupId/members/:userId/disconnect", M1, { params: P(v.id) });
assert.equal(grp().audit.length, before, "falha do LiveKit: nada registrado");
setRemoveResult({ removed: 1, failed: false });
rr = await G("POST", "/:groupId/members/:userId/disconnect", M1, { params: P(v.id) }); assert.equal(rr.statusCode, 200);
assert.deepEqual([grp().audit.at(-1).action, grp().audit.at(-1).targetName], ["call.disconnect", "Vera"]);
// expulsar registra
rr = await G("DELETE", "/:groupId/members/:userId", M1, { params: P(v.id) }); assert.equal(rr.statusCode, 200);
assert.equal(grp().audit.at(-1).action, "member.kick");
// apagar mensagem de outro pela rota do chat
const ch = grp().channels[0].id;
const msg = (await postMessage(db, ms, { subjectId: u.id, displayName: "Ugo" }, ch, "oi")).value.message.id;
const n0 = grp().audit.length;
rr = await call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: M1, params: { channelId: ch, id: String(msg) }, body: {}, query: {} }); assert.equal(rr.statusCode, 200);
assert.equal(grp().audit.length, n0 + 1); assert.equal(grp().audit.at(-1).action, "message.remove");

// ---- ligações
const { readFileSync } = await import("node:fs");
assert.match(readFileSync(new URL("../src/index.ts", import.meta.url), "utf8"), /app\.use\("\/api\/groups", requireSession, groupsRouter\)/);
console.log("rotas de banimento, transferência e registro: ok");
