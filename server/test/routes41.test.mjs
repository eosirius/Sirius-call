// Reordenar canais (PUT /channels-order): permissão, validação, registro, e a regra do client (movedOrder).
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

const order = () => group().channels.map((c) => c.name);
const put = (auth, ids, groupId = gid) => G("PUT", "/:groupId/channels-order", auth, { params: { groupId }, body: { ids } });
for (const [name, type] of [["T1", "text"], ["T2", "text"], ["V2", undefined]]) assert.equal((await create(O, { name, type })).statusCode, 201);
assert.deepEqual(order(), [group().channels[0].name, "T1", "T2", "V2"]);
const ids = () => group().channels.map((c) => c.id);
const [v1, t1, t2, v2] = ids();

// quem não tem "channels.edit" não reordena
assert.equal((await put(M1, [v1, t2, t1, v2])).statusCode, 403);
assert.deepEqual(ids(), [v1, t1, t2, v2]);
// entrada inválida
for (const bad of [[], [v1], [v1, t1, t2], [v1, t1, t2, v2, v2], [v1, t1, t2, "x"], [v1, t1, t1, v2], "nao-lista"]) {
  const rr = await put(O, bad);
  assert.ok([400].includes(rr.statusCode), `inválido: ${JSON.stringify(bad)} -> ${rr.statusCode}`);
}
assert.deepEqual(ids(), [v1, t1, t2, v2], "nada mudou com pedidos inválidos");
// reordena
let rr = await put(O, [v1, t2, t1, v2]);
assert.equal(rr.statusCode, 200); assert.equal(rr.body.changed, true);
assert.deepEqual(ids(), [v1, t2, t1, v2]);
assert.deepEqual((await views(M1)).map((c) => c.id), [v1, t2, t1, v2], "todo mundo vê a nova ordem");
// mesma ordem = sem registro
const n = group().audit.length;
rr = await put(O, [v1, t2, t1, v2]);
assert.equal(rr.statusCode, 200); assert.equal(rr.body.changed, false); assert.equal(group().audit.length, n);
assert.ok(group().audit.some((a) => a.action === "channel.reorder"), "a reordenação foi registrada");
// grupo errado
assert.equal((await put(O, [v1], "nao-existe")).statusCode, 404);
// canal privado não vaza: quem tem channels.edit já vê tudo; o membro comum não reordena mesmo sabendo os ids
const secret = (await create(O, { name: "cofre", type: "text", private: true })).body.channel.id;
assert.equal((await put(X, [v1, t2, t1, v2, secret])).statusCode, 403);
rr = await put(O, [secret, v1, t2, t1, v2]);
assert.equal(rr.statusCode, 200);
assert.equal((await views(X)).some((c) => c.id === secret), false, "privado segue escondido depois de reordenar");

// ---- client: movedOrder
const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
const clientSrc = new URL("../../client/src/", import.meta.url);
const libSrc = await readFile(new URL("lib/channels.ts", clientSrc), "utf8");
const js = ts.transpileModule(libSrc, { compilerOptions: { module: 99, target: 9 } }).outputText;
const lib = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const g = { channels: [{ id: "v1" }, { id: "t1", type: "text" }, { id: "v2" }, { id: "t2", type: "text" }, { id: "s", type: "stage" }] };
assert.deepEqual(lib.movedOrder(g, "v2", "up"), ["v2", "t1", "v1", "t2", "s"], "voz troca com a voz anterior, ignorando o texto no meio");
assert.deepEqual(lib.movedOrder(g, "v2", "down"), ["v1", "t1", "s", "t2", "v2"], "voz desce até o palco (mesma seção)");
assert.equal(lib.movedOrder(g, "v1", "up"), null);
assert.equal(lib.movedOrder(g, "s", "down"), null);
assert.deepEqual(lib.movedOrder(g, "t2", "up"), ["v1", "t2", "v2", "t1", "s"], "texto só troca com texto");
assert.equal(lib.movedOrder(g, "t2", "down"), null);
assert.equal(lib.movedOrder(g, "nada", "up"), null);
const menu = await readFile(new URL("components/shell/ChannelContextMenu.tsx", clientSrc), "utf8");
assert.ok(menu.includes("Mover para cima") && menu.includes("Mover para baixo") && menu.includes("reorderChannels(group.id, ids)"));
const audit = await readFile(new URL("lib/audit.ts", clientSrc), "utf8");
assert.ok(audit.includes('case "channel.reorder"'));

console.log("routes41 ok");
