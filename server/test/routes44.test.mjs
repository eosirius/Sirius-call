// Mensagens salvas: lista pessoal, acesso, limite, mensagem apagada, DMs, convidado e peças da tela.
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


import { chatRouter } from "../.test-build/routes/chat.js";
import { SAVED_LIMIT, listSaved, saveMessage, unsaveMessage } from "../.test-build/chat/saved.js";
import { dmChannelId } from "../.test-build/friends/dm.js";
import { removeMessage } from "../.test-build/chat/chat.js";
const C = (m, p, auth, extra = {}) => call(chatRouter, m, p, { auth, body: {}, params: {}, query: {}, headers: {}, ip: "1.1.1.1", ...extra });
const say = async (who, channel, text) => { const r = await postMessage(db, store, who, channel, text); assert.equal(r.ok, true, `postar: ${text}`); return r.value.message.id; };

const geral = (await create(O, { name: "geral-texto", type: "text" })).body.channel.id;
const cofre = (await create(O, { name: "cofre", type: "text", private: true })).body.channel.id;
const a = await say(M1, geral, "receita de bolo");
const b = await say(M2, geral, "link do jogo");
const secreta = await say(O, cofre, "senha do wifi");

// ---- salvar e listar
let r2 = await C("PUT", "/:channelId/messages/:id/saved", M2, { params: { channelId: geral, id: String(a) } });
assert.equal(r2.statusCode, 200); assert.deepEqual([r2.body.saved, r2.body.count], [true, 1]);
r2 = await C("PUT", "/:channelId/messages/:id/saved", M2, { params: { channelId: geral, id: String(a) } });
assert.equal(r2.body.count, 1, "salvar de novo não duplica");
await new Promise((res) => setTimeout(res, 5));
r2 = await C("PUT", "/:channelId/messages/:id/saved", M2, { params: { channelId: geral, id: String(b) } });
assert.equal(r2.body.count, 2);
r2 = await C("GET", "/saved", M2);
assert.equal(r2.statusCode, 200); assert.equal(r2.body.limit, SAVED_LIMIT);
assert.deepEqual(r2.body.items.map((i) => i.message.body), ["link do jogo", "receita de bolo"], "a mais recente salva primeiro");
assert.equal(r2.body.items[0].channelLabel, "# geral-texto"); assert.equal(r2.body.items[0].groupName, "Nave");
assert.deepEqual((await C("GET", "/saved", M1)).body.items, [], "a lista é pessoal: a outra pessoa não vê");
assert.deepEqual((await C("GET", "/saved", O)).body.items, []);

// ---- acesso: só salva o que pode ler
assert.equal((await C("PUT", "/:channelId/messages/:id/saved", X, { params: { channelId: cofre, id: String(secreta) } })).statusCode, 404, "canal privado: mesmo erro de 'não existe'");
assert.equal((await C("PUT", "/:channelId/messages/:id/saved", M2, { params: { channelId: geral, id: "999999" } })).statusCode, 404, "mensagem que não existe");
assert.equal((await C("PUT", "/:channelId/messages/:id/saved", M2, { params: { channelId: geral, id: "abc" } })).statusCode, 404, "id inválido");
assert.equal((await C("PUT", "/:channelId/messages/:id/saved", M2, { params: { channelId: "chn_nao", id: "1" } })).statusCode, 404);
assert.equal((await C("PUT", "/:channelId/messages/:id/saved", O, { params: { channelId: cofre, id: String(secreta) } })).statusCode, 200, "quem vê, salva");
assert.equal((await C("GET", "/saved", O)).body.items.length, 1);

// ---- tirar da lista
r2 = await C("DELETE", "/:channelId/messages/:id/saved", M2, { params: { channelId: geral, id: String(a) } });
assert.equal(r2.statusCode, 200); assert.deepEqual([r2.body.saved, r2.body.count], [false, 1]);
assert.deepEqual((await C("GET", "/saved", M2)).body.items.map((i) => i.message.body), ["link do jogo"]);
assert.equal((await C("DELETE", "/:channelId/messages/:id/saved", M2, { params: { channelId: geral, id: String(a) } })).statusCode, 200, "tirar o que não está salvo não dá erro");

// ---- mensagem apagada some da lista de vez
const del = await removeMessage(db, store, m2.id, geral, b);
assert.equal(del.ok, true);
assert.deepEqual((await C("GET", "/saved", M2)).body.items, []);
assert.equal(db.get().users.find((u) => u.id === m2.id).savedMessages, undefined, "a lista limpa a entrada morta");

// ---- limite
const ids = [];
for (let i = 0; i < SAVED_LIMIT; i++) ids.push(await say(M1, geral, `m${i}`));
for (const id of ids) assert.equal((await saveMessage(db, store, m1.id, geral, id)).ok, true);
const extra = await say(M1, geral, "a mais");
let lim = await saveMessage(db, store, m1.id, geral, extra);
assert.deepEqual(lim, { ok: false, error: "limit" });
r2 = await C("PUT", "/:channelId/messages/:id/saved", M1, { params: { channelId: geral, id: String(extra) } });
assert.equal(r2.statusCode, 409); assert.match(r2.body.error, /100/);
assert.equal((await saveMessage(db, store, m1.id, geral, ids[0])).ok, true, "salvar de novo o que já está salvo cabe no limite");
assert.equal((await unsaveMessage(db, m1.id, geral, ids[0])).ok, true);
assert.equal((await saveMessage(db, store, m1.id, geral, extra)).ok, true, "abriu uma vaga");

// ---- perdeu o acesso ao canal: some da lista (e volta se o acesso voltar)
assert.equal((await saveMessage(db, store, m2.id, geral, a)).ok, true);
assert.equal((await listSaved(db, store, m2.id)).length, 1);
await db.update((d) => { d.groups[0].memberIds = d.groups[0].memberIds.filter((id) => id !== m2.id); });
assert.deepEqual(await listSaved(db, store, m2.id), [], "saiu do grupo: não lê mais");
assert.equal(db.get().users.find((u) => u.id === m2.id).savedMessages.length, 1, "mas o endereço continua guardado");
await db.update((d) => { d.groups[0].memberIds.push(m2.id); });
assert.equal((await listSaved(db, store, m2.id)).length, 1, "voltou ao grupo: volta à lista");

// ---- conversas diretas
await db.update((d) => { d.friendships.push({ a: m1.id < m2.id ? m1.id : m2.id, b: m1.id < m2.id ? m2.id : m1.id, status: "accepted", createdAt: 1, acceptedAt: 2, requesterId: m1.id }); });
const dm = dmChannelId(m1.id, m2.id);
const dmId = await say(M1, dm, "oi, Milo");
assert.equal((await saveMessage(db, store, m2.id, dm, dmId)).ok, true);
const dmItem = (await listSaved(db, store, m2.id)).find((i) => i.channelId === dm);
assert.equal(dmItem.channelLabel, "Conversa com Mara"); assert.equal(dmItem.groupName, null);
assert.equal((await saveMessage(db, store, x.id, dm, dmId)).ok, false, "quem não é da conversa não salva");

// ---- convidado
const guest = { kind: "guest", subjectId: "guest_abc", displayName: "Visita" };
assert.deepEqual((await C("GET", "/saved", guest)).body.items, []);
assert.equal((await C("PUT", "/:channelId/messages/:id/saved", guest, { params: { channelId: geral, id: String(a) } })).statusCode, 403, "convidado não salva (só contas)");

// ---- peças da tela
const clientSrc = new URL("../../client/src/", import.meta.url);
const src = (f) => readFile(new URL(f, clientSrc), "utf8");
const api = await src("lib/api.ts");
assert.ok(api.includes("listSavedMessages") && api.includes("setMessageSaved"), "api do client");
const panel = await src("components/chat/ChatPanel.tsx");
assert.ok(panel.includes("SavedMessages") && panel.includes("onToggleSaved"), "o chat tem o botão Salvar e a lista");
assert.ok((await src("components/chat/SavedMessages.tsx")).includes("Mensagens salvas"));

console.log("routes44 ok");
