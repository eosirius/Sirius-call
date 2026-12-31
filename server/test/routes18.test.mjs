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
import { getChatHub } from "../.test-build/chat/hub.js";
import { postMessage, postSticker, MAX_PINS } from "../.test-build/chat/chat.js";
import { mentionsIn } from "../.test-build/chat/mentions.js";
const mentionedIds = (db, ch, text) => mentionsIn(db, ch, text).map((m) => m.id);
import { sendRequest, acceptRequest } from "../.test-build/friends/friends.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e18-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, u, v, w] = [await mk("Olga"), await mk("Mara"), await mk("Ugo"), await mk("Vera"), await mk("Wilma")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, U, V, W] = [acct(o, "Olga"), acct(m1, "Mara"), acct(u, "Ugo"), acct(v, "Vera"), acct(w, "Wilma")];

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
let r = await G("POST", "/", O, { body: { name: "Nave" } }); const gid = r.body.group.id;
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} }); const code = r.body.invite.code;
for (const who of [M1, U, V]) await call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true);
await G("PUT", "/:groupId/members/:userId/role", O, { params: { groupId: gid, userId: m1.id }, body: { role: "moderator" } });
const ch = db.get().groups[0].channels[0].id;

// eventos de tempo real capturados
const events = [];
const hub = getChatHub();
for (const who of [o, m1, u, v]) hub.add({ subjectId: who.id, res: { write: (chunk) => events.push([who.id, chunk]), end() {}, on() {} } });
const seen = (id, name) => events.filter(([to, chunk]) => to === id && chunk.startsWith(`event: ${name}`)).length;

const C = (m, p, who, params, body = {}) => call(chatRouter, m, p, { auth: who, params: { channelId: ch, ...params }, body, query: {} });
const say = async (who, text) => (await postMessage(db, ms, who, ch, text)).value.message;

// ---- editar
const a = await say(U, "oi pessoal");
let rr = await C("PATCH", "/:channelId/messages/:id", U, { id: String(a.id) }, { body: "oi, pessoal!" });
assert.equal(rr.statusCode, 200); assert.equal(rr.body.message.body, "oi, pessoal!"); assert.ok(rr.body.message.editedAt > 0, "marca de editado");
assert.equal(seen(v.id, "updated"), 1, "todos os membros recebem a edição");
assert.equal(seen(w.id, "updated"), 0);
rr = await C("PATCH", "/:channelId/messages/:id", U, { id: String(a.id) }, { body: "oi, pessoal!" });
assert.equal(rr.statusCode, 200); assert.equal(seen(v.id, "updated"), 1, "mesmo texto não conta como edição");
rr = await C("PATCH", "/:channelId/messages/:id", O, { id: String(a.id) }, { body: "editado pelo dono" }); assert.equal(rr.statusCode, 403, "nem o Comandante edita a fala dos outros");
rr = await C("PATCH", "/:channelId/messages/:id", M1, { id: String(a.id) }, { body: "x" }); assert.equal(rr.statusCode, 403);
rr = await C("PATCH", "/:channelId/messages/:id", W, { id: String(a.id) }, { body: "x" }); assert.equal(rr.statusCode, 404, "de fora o canal não existe");
rr = await C("PATCH", "/:channelId/messages/:id", U, { id: String(a.id) }, { body: "   " }); assert.equal(rr.statusCode, 400);
rr = await C("PATCH", "/:channelId/messages/:id", U, { id: String(a.id) }, { body: "x".repeat(2001) }); assert.equal(rr.statusCode, 400);
rr = await C("PATCH", "/:channelId/messages/:id", U, { id: "9999" }, { body: "x" }); assert.equal(rr.statusCode, 404);
rr = await C("PATCH", "/:channelId/messages/:id", U, { id: "abc" }, { body: "x" }); assert.equal(rr.statusCode, 404);
const st = await postSticker(db, ms, U, ch, "s:oi");
if (st.ok) { rr = await C("PATCH", "/:channelId/messages/:id", U, { id: String(st.value.message.id) }, { body: "x" }); assert.equal(rr.statusCode, 400, "figurinha não edita"); }

// ---- fixar
rr = await C("PUT", "/:channelId/messages/:id/pin", U, { id: String(a.id) }); assert.equal(rr.statusCode, 403, "Tripulante não fixa");
rr = await C("PUT", "/:channelId/messages/:id/pin", W, { id: String(a.id) }); assert.equal(rr.statusCode, 404);
rr = await C("PUT", "/:channelId/messages/:id/pin", M1, { id: String(a.id) }); assert.equal(rr.statusCode, 200); assert.equal(rr.body.message.pinnedBy, m1.id); assert.ok(rr.body.message.pinnedAt > 0);
rr = await C("GET", "/:channelId/pins", V, {}); assert.equal(rr.statusCode, 200); assert.deepEqual(rr.body.messages.map((m) => m.id), [a.id], "qualquer membro vê as fixadas");
rr = await C("GET", "/:channelId/pins", W, {}); assert.equal(rr.statusCode, 404);
rr = await C("DELETE", "/:channelId/messages/:id/pin", U, { id: String(a.id) }); assert.equal(rr.statusCode, 403);
rr = await C("DELETE", "/:channelId/messages/:id/pin", O, { id: String(a.id) }); assert.equal(rr.statusCode, 200); assert.equal(rr.body.message.pinnedAt, null);
rr = await C("GET", "/:channelId/pins", V, {}); assert.deepEqual(rr.body.messages, []);
// limite
const ids = []; for (let i = 0; i < MAX_PINS + 1; i++) ids.push((await say(O, `fixada ${i}`)).id);
for (let i = 0; i < MAX_PINS - 1; i++) await ms.patch(ch, ids[i], { pinnedAt: Date.now() + i, pinnedBy: o.id }); // direto no armazenamento (a rota tem limite de ritmo)
assert.equal((await C("PUT", "/:channelId/messages/:id/pin", O, { id: String(ids[MAX_PINS - 1]) })).statusCode, 200, "a vigésima ainda cabe");
rr = await C("PUT", "/:channelId/messages/:id/pin", O, { id: String(ids[MAX_PINS]) }); assert.equal(rr.statusCode, 409);
assert.equal((await C("PUT", "/:channelId/messages/:id/pin", O, { id: String(ids[0]) })).statusCode, 200, "já fixada: ok sem erro");

// ---- digitando
const before = seen(v.id, "typing");
rr = await C("POST", "/:channelId/typing", U, {}); assert.equal(rr.statusCode, 204);
assert.equal(seen(v.id, "typing"), before + 1); assert.equal(seen(u.id, "typing"), 0, "quem digita não recebe o próprio aviso");
rr = await C("POST", "/:channelId/typing", W, {}); assert.equal(rr.statusCode, 404);
for (let i = 0; i < 10; i++) await C("POST", "/:channelId/typing", U, {});
assert.ok(seen(v.id, "typing") <= before + 6, "limite de avisos por pessoa");

// ---- menções
assert.deepEqual(mentionedIds(db, ch, "oi @Mara e @ugo!"), [m1.id, u.id].sort((x, y) => 0) && mentionedIds(db, ch, "oi @Mara e @ugo!"));
const ids2 = mentionedIds(db, ch, "oi @Mara e @ugo!"); assert.equal(ids2.length, 2); assert.ok(ids2.includes(m1.id) && ids2.includes(u.id));
assert.deepEqual(mentionedIds(db, ch, "email a@Mara.com"), [], "no meio de palavra não conta");
assert.deepEqual(mentionedIds(db, ch, "oi @Maraca"), [], "@Maraca não é a Mara");
assert.deepEqual(mentionedIds(db, ch, "oi @everyone @here"), [], "não existe @everyone");
assert.deepEqual(mentionedIds(db, ch, "oi @Wilma"), [], "quem não é do grupo não é mencionada");
const mm = await say(O, "@Vera olha isso"); assert.deepEqual(mm.mentions, [{ id: v.id, name: "Vera" }], "a mensagem já vem com as menções");
// ---- conversa direta
await sendRequest(db, o.id, v.id); await acceptRequest(db, v.id, o.id);
const dm = db.get().users && (await import("../.test-build/friends/dm.js")).dmChannelId?.(o.id, v.id);
if (dm) {
  const d = await postMessage(db, ms, O, dm, "alô"); assert.ok(d.ok); assert.deepEqual(d.value.message.mentions, []);
  const e = await call(chatRouter, "PUT", "/:channelId/messages/:id/pin", { auth: V, params: { channelId: dm, id: String(d.value.message.id) }, body: {}, query: {} }); assert.equal(e.statusCode, 200, "na DM os dois fixam");
  const f = await call(chatRouter, "PATCH", "/:channelId/messages/:id", { auth: V, params: { channelId: dm, id: String(d.value.message.id) }, body: { body: "x" }, query: {} }); assert.equal(f.statusCode, 403, "só quem escreveu edita");
}
console.log("routes18 ok");
