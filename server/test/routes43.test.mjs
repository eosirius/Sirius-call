// Limite de pessoas no canal de voz e silenciar canal (neste aparelho).
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { tokenRouter } from "../.test-build/routes/token.js";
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


import { parseUserLimit, roomIsFull, USER_LIMIT } from "../.test-build/groups/capacity.js";
const token = async (auth, channelId) => {
  const route = find(tokenRouter, "POST", "/");
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res);
  await new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res));
    let i = 0; const req = { auth, body: { channelId }, params: {}, query: {}, headers: {}, ip: "1.1.1.1" };
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
  return res;
};
const inRoom = (channelId, ...people) => setRooms([{ name: `ch:${channelId}`, participants: people.map((p, i) => ({ identity: `${p.id}.${i}ab`, name: "x", avatar: null, banner: null, frame: null, badge: null, sharing: false })) }]);

// ---- regras puras
assert.deepEqual(parseUserLimit(null), { ok: true, value: null });
assert.deepEqual(parseUserLimit(0), { ok: true, value: null });
assert.deepEqual(parseUserLimit(2), { ok: true, value: 2 });
assert.deepEqual(parseUserLimit(99), { ok: true, value: 99 });
for (const bad of [1, 100, -3, 2.5, "5", {}, [], NaN, true]) assert.equal(parseUserLimit(bad).ok, false, `inválido: ${String(bad)}`);
assert.equal(roomIsFull(undefined, ["a.1", "b.1"], "c", false), false, "sem limite nunca enche");
assert.equal(roomIsFull(2, ["a.1", "b.1"], "c", false), true, "2 de 2: cheio");
assert.equal(roomIsFull(2, ["a.1", "b.1"], "a", false), false, "quem já está dentro reconecta");
assert.equal(roomIsFull(2, ["a.1", "a.2", "b.1"], "c", false), true, "duas abas da mesma pessoa contam uma vez... e b conta outra: cheio");
assert.equal(roomIsFull(3, ["a.1", "a.2", "b.1"], "c", false), false, "2 pessoas (3 conexões) cabe mais uma");
assert.equal(roomIsFull(2, ["a.1", "b.1"], "c", true), false, "quem pode tirar gente entra mesmo cheio");

// ---- configurar o limite
const [v1] = [voiceId];
let r2 = await patch(O, v1, { userLimit: 2 });
assert.equal(r2.statusCode, 200); assert.equal(r2.body.channel.userLimit, 2);
assert.equal((await views(M1)).find((c) => c.id === v1).userLimit, 2, "todo mundo vê o limite");
assert.equal((await patch(M1, v1, { userLimit: 5 })).statusCode, 403, "membro comum não muda");
for (const bad of [1, 100, "3", 2.5, {}]) assert.equal((await patch(O, v1, { userLimit: bad })).statusCode, 400, `limite inválido ${JSON.stringify(bad)}`);
assert.equal(group().channels.find((c) => c.id === v1).userLimit, 2, "pedido inválido não muda");
const txt = (await create(O, { name: "so-texto", type: "text" })).body.channel.id;
assert.equal((await patch(O, txt, { userLimit: 3 })).statusCode, 400, "texto não tem limite");
const stg = (await create(O, { name: "palco", type: "stage" })).body.channel.id;
assert.equal((await patch(O, stg, { userLimit: 3 })).statusCode, 400, "palco não tem limite");
assert.ok(group().audit.some((a) => a.action === "channel.rename" && a.detail.includes("limite de 2 pessoas")), "registrado");

// ---- o token respeita o limite
inRoom(v1);
assert.equal((await token(M1, v1)).statusCode, 200, "sala vazia entra");
inRoom(v1, m1);
assert.equal((await token(M2, v1)).statusCode, 200, "1 de 2: entra");
inRoom(v1, m1, m2);
r2 = await token(X, v1);
assert.equal(r2.statusCode, 409); assert.match(r2.body.error, /cheio/); assert.equal(r2.body.code, "channel-full");
assert.equal((await token(M1, v1)).statusCode, 200, "quem já está dentro reconecta");
assert.equal((await token(O, v1)).statusCode, 200, "o Comandante entra mesmo cheio");
inRoom(v1, m1, m1);
assert.equal((await token(X, v1)).statusCode, 200, "duas abas da mesma pessoa são uma pessoa só");
setRooms([]);
// tirar o limite
r2 = await patch(O, v1, { userLimit: null });
assert.equal(r2.statusCode, 200); assert.equal(r2.body.channel.userLimit, null);
assert.equal(group().channels.find((c) => c.id === v1).userLimit, undefined);
inRoom(v1, m1, m2, o);
assert.equal((await token(X, v1)).statusCode, 200, "sem limite entra");
setRooms([]);
assert.equal(USER_LIMIT.max, 99);

// ---- silenciar canal (neste aparelho): peças da tela e a regra de quais canais ficam mudos
const clientSrc = new URL("../../client/src/", import.meta.url);
const src = (f) => readFile(new URL(f, clientSrc), "utf8");
const menu = await src("components/shell/ChannelContextMenu.tsx");
assert.ok(menu.includes("Silenciar canal") && menu.includes("setMuted(channel.id, option.ms)") && menu.includes("Reativar canal"), "menu do canal silencia");
const frame = await src("components/shell/AppFrame.tsx");
assert.ok(frame.includes("all || channel.id in mutedGroups"), "o chat deixa de contar não lidas do canal silenciado");
assert.ok(menu.includes("userLimit"), "o menu do canal tem o limite de pessoas");
const api = await src("lib/api.ts");
assert.ok(api.includes("userLimit") && api.includes("setChannelUserLimit"), "api do limite");

console.log("routes43 ok");
