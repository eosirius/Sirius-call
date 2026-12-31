import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { invitesRouter } from "../.test-build/routes/invites.js";
import { roomsRouter } from "../.test-build/routes/rooms.js";
import { tokenRouter } from "../.test-build/routes/token.js";
import { callsRouter, getCallRegistry } from "../.test-build/routes/calls.js";
import { createCallRegistry, RING_MS, LONE_MS, JOIN_GRACE_MS, isCallRoom } from "../.test-build/calls/calls.js";
import { muted, setMuteResult, setRooms, closed } from "../.test-build/services/livekit.js";
import { sendRequest, acceptRequest, blockUser } from "../.test-build/friends/friends.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e16r-"));
const db = await initDatabase(dir);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, u, v, w] = [await mk("Olga"), await mk("Mara"), await mk("Ugo"), await mk("Vera"), await mk("Wilma")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, U, V, W] = [acct(o, "Olga"), acct(m1, "Mara"), acct(u, "Ugo"), acct(v, "Vera"), acct(w, "Wilma")];
const GID = "gst_" + "cd".repeat(8);
const GUEST = { kind: "guest", subjectId: GID, displayName: "Visitante" };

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

// ---- mutar para todos
let r = await G("POST", "/", O, { body: { name: "Nave" } }); const gid = r.body.group.id;
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} }); const code = r.body.invite.code;
for (const who of [M1, U, V]) assert.equal((await call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true)).statusCode, 200);
await G("PUT", "/:groupId/members/:userId/role", O, { params: { groupId: gid, userId: m1.id }, body: { role: "moderator" } });
const MU = (who, target) => G("POST", "/:groupId/members/:userId/mute", who, { params: { groupId: gid, userId: target } });

let rr = await MU(U, v.id); assert.equal(rr.statusCode, 403, "Tripulante não muta");
rr = await MU(GUEST, v.id); assert.equal(rr.statusCode, 403, "convidado nem passa");
rr = await MU(M1, o.id); assert.equal(rr.statusCode, 403, "Oficial não muta o Comandante");
rr = await MU(M1, m1.id); assert.equal(rr.statusCode, 409, "a si mesmo");
assert.equal(muted.length, 0);
const auditBefore = (grp().audit ?? []).length;
setMuteResult({ muted: 0, failed: false, found: false });
rr = await MU(M1, v.id); assert.equal(rr.statusCode, 409); assert.match(rr.body.error, /não está em nenhuma chamada/);
setMuteResult({ muted: 0, failed: true, found: false });
rr = await MU(M1, v.id); assert.equal(rr.statusCode, 502);
setMuteResult({ muted: 0, failed: true, found: true });
rr = await MU(M1, v.id); assert.equal(rr.statusCode, 502);
assert.equal((grp().audit ?? []).length, auditBefore, "falhas não registram");
setMuteResult({ muted: 0, failed: false, found: true });
rr = await MU(M1, v.id); assert.equal(rr.statusCode, 200, "já estava mutado: ok"); assert.equal((grp().audit ?? []).length, auditBefore, "e sem registro");
setMuteResult({ muted: 1, failed: false, found: true });
rr = await MU(M1, v.id); assert.equal(rr.statusCode, 200); assert.equal(rr.body.muted, 1);
assert.deepEqual([grp().audit.at(-1).action, grp().audit.at(-1).actorName, grp().audit.at(-1).targetName], ["call.mute", "Mara", "Vera"]);
assert.ok(muted.at(-1)[0].every((n) => n.startsWith("ch:")), "só salas de canais desta constelação");
rr = await MU(O, v.id); assert.equal(rr.statusCode, 200, "Comandante");

// ---- registro das ligações (relógio e regras)
const ev = { updates: [], ended: [], closed: [] };
const events = {
  update: (view, forId) => ev.updates.push([forId, view.state, view.role]),
  ended: (id, reason, forId) => ev.ended.push([forId, reason]),
  closeRoom: (room) => ev.closed.push(room),
};
const online = new Set([o.id, u.id, v.id, m1.id]);
const reg = createCallRegistry(db, events, (id) => online.has(id));
await db.update((d) => { /* amizades */ });
for (const [a, b] of [[o, u], [o, v], [u, v]]) { await sendRequest(db, a.id, b.id); await acceptRequest(db, b.id, a.id); }

let c = reg.invite(o.id, o.id); assert.equal(c.error, "self");
c = reg.invite(o.id, m1.id); assert.equal(c.error, "not-friends", "só amigos");
c = reg.invite(o.id, w.id); assert.equal(c.error, "not-friends");
online.delete(u.id); c = reg.invite(o.id, u.id); assert.equal(c.error, "offline"); online.add(u.id);
const t0 = 1_000_000;
c = reg.invite(o.id, u.id, t0); assert.equal(c.ok, true);
const id1 = c.value.id; assert.match(c.value.room, /^dc:[0-9a-f]{16}$/); assert.equal(c.value.role, "caller"); assert.equal(c.value.peer.name, "Ugo");
assert.deepEqual(ev.updates.at(-1), [u.id, "ringing", "callee"]);
assert.equal(reg.invite(v.id, u.id).error, "busy", "quem recebe está ocupado");
assert.equal(reg.invite(o.id, v.id).error, "busy", "quem liga está ocupado");
assert.equal(reg.forToken(id1, u.id), null, "quem recebe não entra antes de atender");
assert.ok(reg.forToken(id1, o.id), "quem liga entra e espera");
assert.equal(reg.forToken(id1, v.id), null, "estranho nunca");
assert.equal(reg.answer(o.id, id1, true).error, "not-found", "quem liga não atende a própria ligação");
assert.equal(reg.hangup(u.id, id1).error, "forbidden", "quem recebe recusa por answer");
let a = reg.answer(u.id, id1, true, t0 + 3000); assert.equal(a.ok, true); assert.equal(a.value.state, "active");
assert.deepEqual(ev.updates.at(-1), [o.id, "active", "caller"]);
assert.ok(reg.forToken(id1, u.id));
assert.equal(reg.answer(u.id, id1, true).error, "bad-state");
assert.equal(reg.current(o.id).id, id1); assert.equal(reg.current(v.id), null);
// desligar
assert.equal(reg.hangup(v.id, id1).error, "not-found");
assert.equal(reg.hangup(u.id, id1).ok, true);
assert.deepEqual(ev.ended.slice(-2).map((e) => e[1]), ["hangup", "hangup"]); assert.deepEqual(ev.closed.at(-1), `dc:${id1}`);
assert.equal(reg.size(), 0); assert.equal(reg.forToken(id1, o.id), null, "acabou, some");

// recusar, cancelar, perder
c = reg.invite(o.id, u.id, t0); assert.equal(reg.answer(u.id, c.value.id, false).value, null); assert.equal(ev.ended.at(-1)[1], "declined");
c = reg.invite(o.id, u.id, t0); assert.equal(reg.hangup(o.id, c.value.id).ok, true); assert.equal(ev.ended.at(-1)[1], "canceled");
c = reg.invite(o.id, u.id, t0); reg.sweep(null, t0 + RING_MS - 1); assert.equal(reg.size(), 1); reg.sweep(null, t0 + RING_MS); assert.equal(reg.size(), 0); assert.equal(ev.ended.at(-1)[1], "missed");
// sala vazia depois de atender
c = reg.invite(o.id, u.id, t0); const id2 = c.value.id; reg.answer(u.id, id2, true, t0);
const room2 = `dc:${id2}`;
reg.sweep(new Map(), t0 + JOIN_GRACE_MS - 1000); assert.equal(reg.size(), 1, "dentro da tolerância");
reg.sweep(new Map([[room2, 1]]), t0 + JOIN_GRACE_MS); assert.equal(reg.size(), 1, "começa a contar");
reg.sweep(new Map([[room2, 2]]), t0 + JOIN_GRACE_MS + LONE_MS - 1); assert.equal(reg.size(), 1, "voltaram a ser dois: zera");
reg.sweep(new Map([[room2, 1]]), t0 + JOIN_GRACE_MS + LONE_MS); reg.sweep(new Map([[room2, 1]]), t0 + JOIN_GRACE_MS + LONE_MS * 2 + 1);
assert.equal(reg.size(), 0); assert.equal(ev.ended.at(-1)[1], "expired");
// bloqueio
await blockUser(db, v.id, o.id); assert.equal(reg.invite(o.id, v.id).error, "not-friends", "bloqueado");

// ---- rotas
assert.equal(isCallRoom("dc:abc"), true); assert.equal(isCallRoom("geral"), false);
const CR = (m, p, auth, extra = {}) => call(callsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra });
rr = await CR("POST", "/invite", O, { body: { userId: "zzz" } }); assert.equal(rr.statusCode, 400);
rr = await CR("POST", "/invite", O, { body: { userId: u.id } }); assert.equal(rr.statusCode, 409, "sem conexão de tempo real = offline"); assert.match(rr.body.error, /offline/);
rr = await CR("GET", "/current", O); assert.equal(rr.body.call, null);
rr = await CR("POST", "/:id/answer", U, { params: { id: "x" }, body: { accept: "sim" } }); assert.equal(rr.statusCode, 400);
rr = await CR("POST", "/:id/answer", U, { params: { id: "x" }, body: { accept: true } }); assert.equal(rr.statusCode, 404);
rr = await CR("POST", "/:id/end", U, { params: { id: "x" } }); assert.equal(rr.statusCode, 404);
// token: convidado e estranho
const TK = (who, body) => call(tokenRouter, "POST", "/", { auth: who, body });
rr = await TK(GUEST, { callId: "abc" }); assert.equal(rr.statusCode, 403);
rr = await TK(O, { callId: "abc" }); assert.equal(rr.statusCode, 404);
// salas ocultas
setRooms([{ name: "geral", participants: [], numParticipants: 0 }, { name: "dc:abcd", participants: [], numParticipants: 0 }, { name: "ch:x", participants: [], numParticipants: 0 }]);
rr = await call(roomsRouter, "GET", "/", { auth: O, query: {}, params: {}, body: {} });
assert.deepEqual(rr.body.rooms.map((x) => x.name), ["geral"], "ligações diretas e canais não aparecem");
console.log("routes16 ok");
