import assert from "node:assert/strict";
import { mkdtemp, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { openJsonStore } from "../.test-build/storage/jsonStore.js";
import { emptyDatabase } from "../.test-build/storage/types.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { invitesRouter } from "../.test-build/routes/invites.js";
import { initPhotoStore } from "../.test-build/profile/photoStore.js";
import { cleanupPhotos } from "../.test-build/profile/profile.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { setRooms } from "../.test-build/services/livekit.js";
import { listMembers } from "../.test-build/groups/members.js";
import { UNIVERSE_ICON_IDS } from "../.test-build/groups/icons.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e11r-"));
const db = await initDatabase(dir);
const photos = await initPhotoStore(dir);
setMessageStore(await openFileMessageStore(dir));
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, m2, x] = [await mk("Olga"), await mk("Mara"), await mk("Milo"), await mk("Xico")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, M2, X] = [acct(o, "Olga"), acct(m1, "Mara"), acct(m2, "Milo"), acct(x, "Xico")];
const GID = "gst_" + "ef".repeat(8);
const GUEST = { kind: "guest", subjectId: GID, displayName: "Visitante" };
await db.update((d) => d.sessions.push({ tokenHash: "h", kind: "guest", subjectId: GID, displayName: "Visitante", createdAt: Date.now(), expiresAt: Date.now() + 1e9 }));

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
const G = (m, p, auth, extra = {}) => call(groupsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra });
const join = (who, code) => call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true);
const files = async () => (await readdir(path.join(dir, "avatars"))).filter((f) => f.endsWith(".img")).length;
const JPEG = (n = 40) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 7)]);
const group = () => db.get().groups[0];

// ---- criação: galeria, sem foto, foto inválida
let r = await G("POST", "/", O, { body: { name: "Nave", icon: "g:sol" } });
assert.equal(r.statusCode, 201); assert.equal(r.body.group.icon, "g:sol");
const gid = r.body.group.id;
assert.deepEqual(group().memberInfo[o.id].via, "creator"); assert.ok(group().memberInfo[o.id].joinedAt > 0);
for (const bad of ["g:nao-existe", "u:" + "a".repeat(24), "sol", 5, {}]) {
  r = await G("POST", "/", O, { body: { name: "Outra", icon: bad } }); assert.equal(r.statusCode, 400, JSON.stringify(bad));
}
r = await G("POST", "/", O, { body: { name: "Sem foto" } }); assert.equal(r.statusCode, 201); assert.equal(r.body.group.icon, null);
await G("DELETE", "/:groupId", O, { params: { groupId: r.body.group.id } });
assert.equal(db.get().groups.length, 1);
assert.equal(UNIVERSE_ICON_IDS.length, new Set(UNIVERSE_ICON_IDS).size, "ids da galeria sem repetição");

// ---- entrada: data e código do convite
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} });
const code = r.body.invite.code;
assert.equal((await join(M1, code)).statusCode, 200); assert.equal((await join(M2, code)).statusCode, 200); assert.equal((await join(GUEST, code)).statusCode, 200);
assert.deepEqual([group().memberInfo[m1.id].via, group().memberInfo[m1.id].code], ["invite", code]);
const joinedBefore = group().memberInfo[m1.id].joinedAt;
await join(M1, code); assert.equal(group().memberInfo[m1.id].joinedAt, joinedBefore, "entrar de novo sendo membro não troca a data");
assert.equal(db.get().invites[0].uses, 3);
// revogar o convite não apaga o código gravado em quem entrou por ele
await G("DELETE", "/:groupId/invites/:code", O, { params: { groupId: gid, code } });
assert.equal(group().memberInfo[m2.id].code, code);

// ---- lista de membros: o que cada um vê
setRooms([]);
const P = (userId) => ({ groupId: gid, userId });
r = await G("GET", "/:groupId/members", O, { params: { groupId: gid } });
const byName = (rr, n) => rr.body.members.find((m) => m.name === n);
let mara = byName(r, "Mara"), olga = byName(r, "Olga"), vis = byName(r, "Visitante");
assert.deepEqual(mara.origin, { type: "invite", code }); assert.equal(mara.username, "mara"); assert.equal(mara.accountCreatedAt, db.get().users.find((u) => u.id === m1.id).createdAt);
assert.equal(mara.joinedAt, joinedBefore);
assert.deepEqual(olga.origin, { type: "creator" }); assert.equal(olga.joinedAt, group().createdAt);
assert.equal(vis.username, null); assert.equal(vis.accountCreatedAt, null); assert.equal(vis.origin.type, "invite");
r = await G("GET", "/:groupId/members", M1, { params: { groupId: gid } });
mara = byName(r, "Mara");
assert.equal(typeof byName(r, "Milo").joinedAt, "number", "todo membro vê a data de entrada");
for (const m of r.body.members) { assert.equal(m.origin, null); assert.equal(m.username, null); assert.equal(m.accountCreatedAt, null); }
r = await G("GET", "/:groupId/members", X, { params: { groupId: gid } }); assert.equal(r.statusCode, 404);

// ---- membro antigo (sem registro) continua valendo
const saved = structuredClone(group().memberInfo);
await db.update((d) => { delete d.groups[0].memberInfo; });
r = await G("GET", "/:groupId/members", O, { params: { groupId: gid } });
assert.deepEqual([byName(r, "Mara").joinedAt, byName(r, "Mara").origin], [null, { type: "unknown" }]);
assert.deepEqual([byName(r, "Olga").joinedAt, byName(r, "Olga").origin], [group().createdAt, { type: "creator" }], "o Comandante original: criador desde a criação");
await db.update((d) => { d.groups[0].audit = [{ id: 1, at: 1, action: "owner.transfer", actorId: "x", actorName: "x", targetId: null, targetName: null, detail: null }]; });
r = await G("GET", "/:groupId/members", O, { params: { groupId: gid } });
assert.deepEqual([byName(r, "Olga").joinedAt, byName(r, "Olga").origin.type], [null, "unknown"], "depois de uma transferência não dá para afirmar quem criou");
await db.update((d) => { d.groups[0].memberInfo = saved; d.groups[0].audit = []; });

// ---- status: em chamada, online, offline, invisível
const room = "ch:" + group().channels[0].id;
setRooms([{ name: room, participants: [{ identity: `${m1.id}.a`, name: "Mara" }] }, { name: "sala-rapida", participants: [{ identity: `${m2.id}.a`, name: "Milo" }] }]);
r = await G("GET", "/:groupId/members", M2, { params: { groupId: gid } });
assert.deepEqual([byName(r, "Mara").status, byName(r, "Milo").status, byName(r, "Olga").status, byName(r, "Visitante").status], ["in-call", "online", "offline", "offline"], "sala rápida não conta como chamada da constelação; eu mesmo estou online");
await db.update((d) => { d.users.find((u) => u.id === m1.id).presence = "invisible"; });
r = await G("GET", "/:groupId/members", O, { params: { groupId: gid } });
assert.equal(byName(r, "Mara").status, "offline", "invisível aparece offline");
r = await G("GET", "/:groupId/members", M1, { params: { groupId: gid } });
assert.equal(byName(r, "Mara").status, "in-call", "para si mesma, não");
const online = listMembers(db, O.subjectId, gid, { rooms: [], isOnline: (id) => id === m2.id }).value;
assert.equal(online.find((m) => m.id === m2.id).status, "online");
await db.update((d) => { delete d.users.find((u) => u.id === m1.id).presence; });
setRooms([]);

// ---- PATCH: só o Comandante
await G("PUT", "/:groupId/members/:userId/role", O, { params: P(m1.id), body: { role: "moderator" } });
r = await G("PATCH", "/:groupId", O, { params: { groupId: gid }, body: { name: "  Nave Mãe  ", icon: "g:buraco-negro" } });
assert.equal(r.statusCode, 200); assert.deepEqual([r.body.group.name, r.body.group.icon], ["Nave Mãe", "g:buraco-negro"]);
assert.equal(group().audit.at(-1).action, "group.edit"); assert.equal(group().audit.at(-1).detail, "nome e foto");
for (const [who, status] of [[M1, 403], [M2, 403], [X, 404], [GUEST, 403]]) {
  r = await G("PATCH", "/:groupId", who, { params: { groupId: gid }, body: { name: "Invasão", icon: "g:sol" } });
  assert.equal(r.statusCode, status, `${who.displayName} não edita`);
}
assert.deepEqual([group().name, group().icon], ["Nave Mãe", "g:buraco-negro"], "nada mudou");
for (const body of [{}, { name: "" }, { name: "x".repeat(40) }, { icon: "g:inventada" }, { icon: "u:" + "b".repeat(24) }, { icon: 7 }]) {
  r = await G("PATCH", "/:groupId", O, { params: { groupId: gid }, body }); assert.equal(r.statusCode, 400, JSON.stringify(body));
}
const auditLen = group().audit.length;
r = await G("PATCH", "/:groupId", O, { params: { groupId: gid }, body: { name: "Nave Mãe" } }); assert.equal(r.statusCode, 200);
assert.equal(group().audit.length, auditLen, "repetir o mesmo valor não gera registro");
r = await G("PATCH", "/:groupId", O, { params: { groupId: gid }, body: { icon: null } });
assert.equal(r.body.group.icon, null); assert.equal("icon" in group(), false);

// ---- foto enviada
assert.equal(await files(), 0);
for (const [who, status] of [[M1, 403], [M2, 403], [X, 404], [GUEST, 403]]) {
  r = await G("PUT", "/:groupId/icon/photo", who, { params: { groupId: gid }, body: JPEG() }); assert.equal(r.statusCode, status);
}
assert.equal(await files(), 0, "quem não pode não cria nem um arquivo solto");
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: Buffer.from("isto não é imagem") }); assert.equal(r.statusCode, 400);
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: undefined }); assert.equal(r.statusCode, 415);
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: JPEG(70 * 1024) }); assert.equal(r.statusCode, 400, "acima de 64 KB");
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: JPEG(), fakeRawError: { status: 413 } }); assert.equal(r.statusCode, 413);
assert.equal(await files(), 0);
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: JPEG() });
assert.equal(r.statusCode, 200); assert.match(r.body.group.icon, /^u:[a-f0-9]{24}$/);
const key1 = r.body.group.icon.slice(2); assert.equal(await files(), 1); assert.ok(await photos.read(key1));
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: JPEG(50) });
const key2 = r.body.group.icon.slice(2); assert.notEqual(key1, key2); assert.equal(await files(), 1, "a foto anterior é apagada"); assert.equal(await photos.read(key1), null);
// a faxina não apaga a foto de uma constelação
assert.equal(await cleanupPhotos(db, photos), 0); assert.ok(await photos.read(key2));
// ir para a galeria apaga o arquivo
r = await G("PATCH", "/:groupId", O, { params: { groupId: gid }, body: { icon: "g:saturno" } }); assert.equal(r.body.group.icon, "g:saturno"); assert.equal(await files(), 0);
// apagar a constelação apaga a foto
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: JPEG() }); assert.equal(await files(), 1);
// o grupo vai embora no meio do caminho: a foto recém-gravada não sobra
const wasOwner = group().ownerId;
r = await G("DELETE", "/:groupId", O, { params: { groupId: gid } }); assert.equal(r.statusCode, 200);
assert.equal(await files(), 0, "apagar a constelação apaga a foto dela"); assert.equal(wasOwner, o.id);
r = await G("PUT", "/:groupId/icon/photo", O, { params: { groupId: gid }, body: JPEG() }); assert.equal(r.statusCode, 404); assert.equal(await files(), 0);

// ---- sair, ser expulso e voltar: nova data, novo registro
r = await G("POST", "/", O, { body: { name: "Base" } }); const g2 = r.body.group.id;
r = await G("POST", "/:groupId/invites", O, { params: { groupId: g2 }, body: {} }); const c2 = r.body.invite.code;
await join(M1, c2); await join(M2, c2);
assert.ok(db.get().groups[0].memberInfo[m1.id]);
await G("DELETE", "/:groupId/members/:userId", O, { params: { groupId: g2, userId: m1.id } });
assert.equal(db.get().groups[0].memberInfo[m1.id], undefined, "expulso perde o registro");
await G("POST", "/:groupId/leave", M2, { params: { groupId: g2 } });
assert.equal(db.get().groups[0].memberInfo[m2.id], undefined, "quem sai perde o registro");
await G("POST", "/:groupId/invites", O, { params: { groupId: g2 }, body: {} });
await join(M1, c2); assert.equal(db.get().groups[0].memberInfo[m1.id].code, c2);
assert.deepEqual(Object.keys(db.get().groups[0].memberInfo).sort(), [o.id, m1.id].sort());

// ---- persistência em arquivo
await db.flush?.();
const reopened = await openJsonStore(path.join(dir, "db.json"), emptyDatabase);
const g = reopened.get().groups[0];
assert.equal(g.memberInfo[m1.id].via, "invite"); assert.equal(g.memberInfo[o.id].via, "creator");
console.log("foto da constelação, entrada, status e permissões: ok");
