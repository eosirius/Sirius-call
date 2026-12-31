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
import { removed, setRemoveResult, setRooms } from "../.test-build/services/livekit.js";
import { accessFor, postMessage } from "../.test-build/chat/chat.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e7r-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, m2, u, v, x] = [await mk("Olga"), await mk("Mara"), await mk("Milo"), await mk("Ugo"), await mk("Vera"), await mk("Xico")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, M2, U, V, X] = [acct(o, "Olga"), acct(m1, "Mara"), acct(m2, "Milo"), acct(u, "Ugo"), acct(v, "Vera"), acct(x, "Xico")];
const GID = "gst_" + "cd".repeat(8);
const GUEST = { kind: "guest", subjectId: GID, displayName: "Visitante" };
await db.update((d) => d.sessions.push({ tokenHash: "h", kind: "guest", subjectId: GID, displayName: "Visitante", createdAt: Date.now(), expiresAt: Date.now() + 1e9 }));

const find = (router, m, p) => router.routes.find((r) => r.method === m && r.path === p);
async function call(router, m, p, req, skipSession = false) {
  let route = find(router, m, p); assert.ok(route, `${m} ${p} existe`);
  if (skipSession) route = { ...route, handlers: route.handlers.slice(1) }; // o requireSession (cabeçalho Authorization) roda no index.ts, não aqui
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const G = (m, p, auth, extra = {}) => call(groupsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra });

// grupo + convite pelas rotas
let r = await G("POST", "/", O, { body: { name: "Nave" } }); assert.equal(r.statusCode, 201);
const gid = r.body.group.id;
assert.equal(r.body.group.role, "owner"); assert.equal(r.body.group.isOwner, true); assert.equal(r.body.group.permissions.length, 25);
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} }); assert.equal(r.statusCode, 201);
const code = r.body.invite.code;
for (const who of [M1, M2, U, V, GUEST]) { const j = await call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true); assert.equal(j.statusCode, 200); }
const P = (groupId, userId) => ({ groupId, userId });

// ---- cargos
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P(gid, m1.id), body: { role: "owner" } }); assert.equal(r.statusCode, 400, "não dá para criar outro Comandante");
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P(gid, m1.id), body: {} }); assert.equal(r.statusCode, 400);
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P(gid, m1.id), body: { role: "moderator" } });
assert.equal(r.statusCode, 200); assert.deepEqual(r.body, { role: "moderator" });
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P(gid, m2.id), body: { role: "moderator" } }); assert.equal(r.statusCode, 200);
r = await G("PUT", "/:groupId/members/:userId/role", M1, { params: P(gid, u.id), body: { role: "moderator" } });
assert.equal(r.statusCode, 403); assert.match(r.body.error, /cargo/i);
r = await G("PUT", "/:groupId/members/:userId/role", M1, { params: P(gid, m2.id), body: { role: "member" } }); assert.equal(r.statusCode, 403, "Oficial não rebaixa Oficial");
r = await G("PUT", "/:groupId/members/:userId/role", X, { params: P(gid, u.id), body: { role: "moderator" } }); assert.equal(r.statusCode, 404, "de fora: o grupo não existe");
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P(gid, o.id), body: { role: "member" } }); assert.equal(r.statusCode, 409, "a si mesmo");
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P(gid, GID), body: { role: "moderator" } }); assert.equal(r.statusCode, 409); assert.match(r.body.error, /Convidados/);
r = await G("PUT", "/:groupId/members/:userId/role", GUEST, { params: P(gid, u.id), body: { role: "moderator" } }); assert.equal(r.statusCode, 403, "convidado: nem passa pelo requireAccount");
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P(gid, x.id), body: { role: "moderator" } }); assert.equal(r.statusCode, 404, "alvo de fora");

// ---- a lista de grupos (o que o app recebe) e a de membros
setRooms([{ name: "ch:" + (await db.get().groups[0].channels[0].id), participants: [{ identity: `${m1.id}.zz`, name: "Mara", avatar: null, banner: null, frame: null, badge: null, sharing: false }] }]);
r = await G("GET", "/", M1);
let view = r.body.groups[0];
assert.equal(view.role, "moderator"); assert.equal(view.isOwner, false);
assert.deepEqual(view.permissions, ["channels.create", "invites.manage", "members.kick", "members.timeout", "calls.disconnect", "messages.moderate", "members.ban", "audit.view", "chat.send", "chat.attach", "chat.react", "chat.mention-all", "call.connect", "call.speak", "call.video", "stage.moderate", "stage.speak", "stage.request"]);
assert.deepEqual(view.staff.map((s) => s.role), ["owner", "moderator", "moderator"]);
assert.equal(view.channels[0].participants[0].role, "moderator");
r = await G("GET", "/", U); assert.deepEqual(r.body.groups[0].permissions, ["chat.send", "chat.attach", "chat.react", "call.connect", "call.speak", "call.video", "stage.request"]); assert.equal(r.body.groups[0].role, "member");
r = await G("GET", "/", X); assert.deepEqual(r.body.groups, []);
r = await G("GET", "/:groupId/members", U, { params: { groupId: gid } });
assert.equal(r.statusCode, 200); assert.deepEqual(r.body.members.map((m) => m.role), ["owner", "moderator", "moderator", "member", "member", "member"]);
assert.ok(r.body.members.every((m) => !m.canKick && !m.canDisconnect && !m.canSetRole));
r = await G("GET", "/:groupId/members", GUEST, { params: { groupId: gid } }); assert.equal(r.statusCode, 200, "convidado do grupo pode ver");
r = await G("GET", "/:groupId/members", X, { params: { groupId: gid } }); assert.equal(r.statusCode, 404);
r = await G("GET", "/:groupId/members", O, { params: { groupId: gid } });
assert.deepEqual(r.body.members.find((m) => m.id === GID), { ...r.body.members.find((m) => m.id === GID), guest: true, name: "Visitante", canKick: true, canDisconnect: true, canSetRole: false });
assert.equal(JSON.stringify(r.body).includes("passwordHash"), false);

// ---- convites
r = await G("GET", "/:groupId/invites", U, { params: { groupId: gid } }); assert.equal(r.statusCode, 403);
r = await G("POST", "/:groupId/invites", M1, { params: { groupId: gid }, body: {} }); assert.equal(r.statusCode, 201, "Oficial cria convite");
const c1 = r.body.invite.code;
r = await G("GET", "/:groupId/invites", M1, { params: { groupId: gid } });
assert.deepEqual(Object.fromEntries(r.body.invites.map((i) => [i.code, i.canRevoke])), { [code]: false, [c1]: true });
r = await G("DELETE", "/:groupId/invites/:code", M2, { params: { groupId: gid, code: c1 } }); assert.equal(r.statusCode, 403); assert.match(r.body.error, /igual ou superior/);
r = await G("DELETE", "/:groupId/invites/:code", M1, { params: { groupId: gid, code } }); assert.equal(r.statusCode, 403);
r = await G("DELETE", "/:groupId/invites/:code", M1, { params: { groupId: gid, code: c1 } }); assert.equal(r.statusCode, 200);

// ---- canais
r = await G("POST", "/:groupId/channels", M1, { params: { groupId: gid }, body: { name: "Jogos" } }); assert.equal(r.statusCode, 201, "Oficial cria canal");
const jogos = r.body.channel.id;
r = await G("POST", "/:groupId/channels", U, { params: { groupId: gid }, body: { name: "Nao" } }); assert.equal(r.statusCode, 403);
r = await G("DELETE", "/:groupId/channels/:channelId", M1, { params: { groupId: gid, channelId: jogos } }); assert.equal(r.statusCode, 403, "Oficial não apaga canal");
r = await G("DELETE", "/:groupId", M1, { params: { groupId: gid } }); assert.equal(r.statusCode, 403, "nem a constelação");
assert.equal(db.get().groups.length, 1);

// ---- chat: moderação com hierarquia, pela rota de verdade
const ch = db.get().groups[0].channels[0].id;
const say = async (who, text) => (await postMessage(db, ms, who, ch, text)).value.message.id;
const [mU, mM2, mO] = [await say(U, "u"), await say(M2, "m2"), await say(O, "o")];
const delMsg = (who, mid) => call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: who, params: { channelId: ch, id: String(mid) }, body: {}, query: {} });
r = await delMsg(U, mM2); assert.equal(r.statusCode, 403);
r = await delMsg(M1, mM2); assert.equal(r.statusCode, 403, "Oficial x Oficial");
r = await delMsg(M1, mO); assert.equal(r.statusCode, 403, "Oficial x Comandante");
r = await delMsg(M1, mU); assert.equal(r.statusCode, 200, "Oficial x Tripulante");
r = await delMsg(O, mM2); assert.equal(r.statusCode, 200, "Comandante x Oficial");

// ---- expulsar DA CHAMADA: só desconecta; a pessoa segue na constelação
const memberIds = () => [...db.get().groups[0].memberIds].sort().join();
const idsBefore = memberIds();
const D = (who, target) => G("POST", "/:groupId/members/:userId/disconnect", who, { params: P(gid, target) });
r = await D(U, v.id); assert.equal(r.statusCode, 403, "Tripulante não");
r = await D(GUEST, v.id); assert.equal(r.statusCode, 403, "convidado nem passa pelo requireAccount");
r = await D(X, v.id); assert.equal(r.statusCode, 404);
r = await D(M1, x.id); assert.equal(r.statusCode, 404, "alvo de fora");
r = await D(M1, m2.id); assert.equal(r.statusCode, 403); assert.match(r.body.error, /igual ou superior/);
r = await D(M1, o.id); assert.equal(r.statusCode, 403);
r = await D(M1, m1.id); assert.equal(r.statusCode, 409, "a si mesmo");
assert.equal(removed.length, 0, "negadas não tocam no LiveKit");
setRemoveResult({ removed: 0, failed: false });
r = await D(M1, v.id); assert.equal(r.statusCode, 409); assert.match(r.body.error, /não está em nenhuma chamada/);
setRemoveResult({ removed: 0, failed: true });
r = await D(M1, v.id); assert.equal(r.statusCode, 502, "LiveKit fora do ar: avisa, não diz que deu certo");
setRemoveResult({ removed: 1, failed: false });
removed.length = 0;
r = await D(M1, v.id); assert.equal(r.statusCode, 200); assert.deepEqual(r.body, { ok: true, disconnected: 1 });
assert.equal(removed.length, 1); assert.equal(removed[0][1], v.id); assert.equal(removed[0][0].length, 2);
assert.equal(memberIds(), idsBefore, "continua membro");
r = await G("GET", "/", V); assert.equal(r.body.groups.length, 1, "ainda vê a constelação");
assert.ok(accessFor(db, v.id, ch), "e o canal e o chat");
r = await D(O, m1.id); assert.equal(r.statusCode, 200, "Comandante tira Oficial da chamada");
removed.length = 0;

// ---- expulsar DA CONSTELAÇÃO
r = await G("DELETE", "/:groupId/members/:userId", U, { params: P(gid, v.id) }); assert.equal(r.statusCode, 403);
r = await G("DELETE", "/:groupId/members/:userId", GUEST, { params: P(gid, v.id) }); assert.equal(r.statusCode, 403);
r = await G("DELETE", "/:groupId/members/:userId", M1, { params: P(gid, m2.id) }); assert.equal(r.statusCode, 403); assert.match(r.body.error, /igual ou superior/);
r = await G("DELETE", "/:groupId/members/:userId", M1, { params: P(gid, o.id) }); assert.equal(r.statusCode, 403);
r = await G("DELETE", "/:groupId/members/:userId", M1, { params: P(gid, m1.id) }); assert.equal(r.statusCode, 409);
r = await G("DELETE", "/:groupId/members/:userId", M1, { params: P(gid, x.id) }); assert.equal(r.statusCode, 404);
r = await G("DELETE", "/:groupId/members/:userId", X, { params: P(gid, v.id) }); assert.equal(r.statusCode, 404);
assert.equal(removed.length, 0, "negadas não tocam no LiveKit");
r = await G("DELETE", "/:groupId/members/:userId", M1, { params: P(gid, v.id) });
assert.equal(r.statusCode, 200);
assert.equal(removed.length, 1); assert.equal(removed[0][1], v.id); assert.equal(removed[0][0].length, 2, "todas as salas do grupo");
assert.ok(removed[0][0].every((n) => n.startsWith("ch:")));
r = await G("GET", "/", V); assert.deepEqual(r.body.groups, [], "expulso não vê mais o grupo");
r = await G("DELETE", "/:groupId/members/:userId", O, { params: P(gid, m1.id) }); assert.equal(r.statusCode, 200, "Comandante expulsa Oficial");
r = await G("GET", "/", M1); assert.deepEqual(r.body.groups, []);
assert.deepEqual(db.get().groups[0].moderatorIds, [m2.id]);
// token e chat também fecham para o expulso
const tok = await import("../.test-build/chat/chat.js");
assert.equal(tok.accessFor(db, v.id, ch), null);

// ---- ligações no index.ts: as rotas de grupos continuam atrás de sessão
const { readFileSync } = await import("node:fs");
const idx = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
assert.match(idx, /app\.use\("\/api\/groups", requireSession, groupsRouter\)/);
console.log("rotas de cargos, membros, convites, canais, chat e expulsão: ok");
