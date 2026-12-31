// Aniversário (profile/birthday.ts + /api/profile/birthday + MemberView.birthday + exportação).
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { profileRouter } from "../.test-build/routes/profile.js";
import { parseBirthday, birthdayOf, setBirthday } from "../.test-build/profile/birthday.js";
import { buildAccountExport } from "../.test-build/auth/accountExport.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { setRooms } from "../.test-build/services/livekit.js";
import { accessFor, postMessage, typingTargets } from "../.test-build/chat/chat.js";
import { searchAll } from "../.test-build/search/search.js";
import { findChannelForMember } from "../.test-build/groups/groups.js";
import { channelAccessOf, isPrivateChannel, normalizeShape, viewerIds, visibleChannels, channelKindOf } from "../.test-build/groups/channelAccess.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e39-"));
const db = await initDatabase(dir);
const store = await openFileMessageStore(dir);
setMessageStore(store);
setRooms([]);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, m2, x] = [await mk("Olga"), await mk("Mara"), await mk("Milo"), await mk("Xico")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, M2, X] = [acct(o, "Olga"), acct(m1, "Mara"), acct(m2, "Milo"), acct(x, "Xico")];

const find = (router, m, p) => router.routes.find((r) => r.method === m && r.path === p);
async function call(router, m, p, req, skipSession = false) {
  let route = find(router, m, p); assert.ok(route, `${m} ${p} existe`);
  if (skipSession) route = { ...route, handlers: route.handlers.slice(1) };
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const G = (m, p, auth, extra = {}) => call(groupsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra, headers: {}, ip: "1.1.1.1" });
const group = () => db.get().groups[0];

// ---- grupo com Olga (Comandante), Mara, Milo e Xico
let r = await G("POST", "/", O, { body: { name: "Nave" } });
assert.equal(r.statusCode, 201);
const gid = r.body.group.id;
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} });
const code = r.body.invite.code;
const { invitesRouter } = await import("../.test-build/routes/invites.js");
for (const who of [M1, M2, X]) assert.equal((await call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true)).statusCode, 200);
const voiceId = group().channels[0].id;
const P = (extra = {}) => ({ groupId: gid, ...extra });
const create = (auth, body) => G("POST", "/:groupId/channels", auth, { params: P(), body });
const patch = (auth, channelId, body) => G("PATCH", "/:groupId/channels/:channelId", auth, { params: P({ channelId }), body });
const views = async (auth) => (await G("GET", "/", auth)).body.groups.find((g) => g.id === gid).channels;


const P2 = (m, p, auth, body = {}) => call(profileRouter, m, p, { auth, body, params: {}, query: {}, headers: {}, ip: "1.1.1.1" });
const members = async (auth) => (await G("GET", "/:groupId/members", auth, { params: { groupId: gid } })).body.members;

// ---- parseBirthday (puro)
assert.deepEqual(parseBirthday({ day: 15, month: 3 }), { ok: true, birthday: { day: 15, month: 3 } });
assert.deepEqual(parseBirthday(null), { ok: true, birthday: null }); assert.deepEqual(parseBirthday(undefined), { ok: true, birthday: null });
assert.deepEqual(parseBirthday({ day: 29, month: 2 }), { ok: true, birthday: { day: 29, month: 2 } }, "29 de fevereiro vale");
assert.deepEqual(parseBirthday({ day: 1, month: 1 }).birthday, { day: 1, month: 1 });
assert.deepEqual(parseBirthday({ day: 31, month: 12 }).birthday, { day: 31, month: 12 });
for (const [d, m] of [[30, 2], [31, 4], [31, 6], [31, 9], [31, 11], [0, 5], [32, 5], [-1, 5], [5, 0], [5, 13], [1.5, 5], [5, 2.5]]) assert.equal(parseBirthday({ day: d, month: m }).ok, false, `${d}/${m} não existe`);
for (const v of ["15/03", 5, true, [], [15, 3], {}, { day: 15 }, { month: 3 }, { day: "15", month: "3" }, { day: null, month: 3 }, { day: NaN, month: 3 }]) assert.equal(parseBirthday(v).ok, false, JSON.stringify(v));
for (const m of [1, 3, 5, 7, 8, 10, 12]) assert.equal(parseBirthday({ day: 31, month: m }).ok, true, `31 em ${m}`);
for (const m of [4, 6, 9, 11]) assert.equal(parseBirthday({ day: 30, month: m }).ok, true, `30 em ${m}`);
assert.deepEqual(parseBirthday({ day: 15, month: 3, year: 1999 }).birthday, { day: 15, month: 3 }, "o ano nunca passa");

// ---- rotas
r = await P2("GET", "/birthday", M1); assert.equal(r.statusCode, 200); assert.deepEqual(r.body, { birthday: null });
r = await P2("PUT", "/birthday", M1, { birthday: { day: 7, month: 9, year: 2001 } }); assert.equal(r.statusCode, 200); assert.deepEqual(r.body, { birthday: { day: 7, month: 9 } });
assert.deepEqual(db.get().users.find((u) => u.id === m1.id).birthday, { day: 7, month: 9 }, "grava só dia e mês");
assert.deepEqual((await P2("GET", "/birthday", M1)).body, { birthday: { day: 7, month: 9 } });
assert.deepEqual((await P2("GET", "/birthday", M2)).body, { birthday: null }, "cada conta tem o seu");
assert.equal((await P2("PUT", "/birthday", M1, { birthday: { day: 31, month: 4 } })).statusCode, 400);
assert.equal((await P2("PUT", "/birthday", M1, { birthday: "hoje" })).statusCode, 400);
assert.deepEqual((await P2("GET", "/birthday", M1)).body, { birthday: { day: 7, month: 9 } }, "erro não apaga o que estava salvo");
const guest = { kind: "guest", subjectId: "gst_aaaaaaaaaaaaaaaa", displayName: "Visita" };
assert.equal((await P2("PUT", "/birthday", guest, { birthday: { day: 1, month: 1 } })).statusCode, 403);
assert.equal((await P2("GET", "/birthday", guest)).statusCode, 403);

// ---- lista de membros
let list = await members(O);
assert.deepEqual(list.find((m) => m.id === m1.id).birthday, { day: 7, month: 9 });
assert.equal(list.find((m) => m.id === m2.id).birthday, null);
assert.deepEqual((await members(M2)).find((m) => m.id === m1.id).birthday, { day: 7, month: 9 }, "Tripulante também vê");
const outsider = await mk("Fora");
const rOut = await G("GET", "/:groupId/members", { kind: "user", subjectId: outsider.id, displayName: "Fora" }, { params: { groupId: gid } });
assert.notEqual(rOut.statusCode, 200, "de fora não vê a lista");

// ---- valor guardado estragado não vaza
db.get().users.find((u) => u.id === m2.id).birthday = { day: 31, month: 2 };
assert.equal(birthdayOf(db, m2.id), null, "dado inválido vira null");
assert.equal((await members(O)).find((m) => m.id === m2.id).birthday, null);
delete db.get().users.find((u) => u.id === m2.id).birthday;
assert.equal(birthdayOf(db, "nao-existe"), null);
assert.equal(await setBirthday(db, "nao-existe", { day: 1, month: 1 }), false);

// ---- apagar
r = await P2("PUT", "/birthday", M1, { birthday: null }); assert.deepEqual(r.body, { birthday: null });
assert.equal(db.get().users.find((u) => u.id === m1.id).birthday, undefined, "campo some");
assert.equal((await members(O)).find((m) => m.id === m1.id).birthday, null);

// ---- exportação
await P2("PUT", "/birthday", M2, { birthday: { day: 29, month: 2 } });
const exp = buildAccountExport(db.get(), db.get().users.find((u) => u.id === m2.id), Date.now());
assert.deepEqual(exp.profile.birthday, { day: 29, month: 2 });
assert.equal(buildAccountExport(db.get(), db.get().users.find((u) => u.id === m1.id), Date.now()).profile.birthday, null);

// ---- limite de trocas
let last = 200; for (let i = 0; i < 25 && last === 200; i++) last = (await P2("PUT", "/birthday", O, { birthday: { day: 1 + (i % 28), month: 1 } })).statusCode;
assert.equal(last, 429, "20 trocas por minuto");

console.log("routes69 ok");
