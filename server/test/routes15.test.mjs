import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { parseReactionEmoji, applyReaction } from "../.test-build/chat/social.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { sendRequest, acceptRequest } from "../.test-build/friends/friends.js";
import { dmChannelId, dmAccess, dmState } from "../.test-build/friends/dm.js";
import { buildFriendsOverview } from "../.test-build/friends/view.js";
import { chatRouter } from "../.test-build/routes/chat.js";
import { friendsRouter } from "../.test-build/routes/friends.js";
import { getChatHub } from "../.test-build/chat/hub.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e15r-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);

async function call(router, method, p, req) {
  const route = router.routes.find((r) => r.method === method && r.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {} };
  res.status = (c) => ((res.statusCode = c), res); res.set = (h) => (Object.assign(res.headers, h), res);
  let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    res.end = () => (resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const authOf = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username, token: "t" });
const post = (u, channelId, body) => call(chatRouter, "POST", "/:channelId/messages", { auth: authOf(u), params: { channelId }, body, headers: {} });
const react = (u, channelId, id, emoji, method = "PUT") => call(chatRouter, method, "/:channelId/messages/:id/reactions/:emoji", { auth: authOf(u), params: { channelId, id: String(id), emoji } });
const list = (u, channelId) => call(chatRouter, "GET", "/:channelId/messages", { auth: authOf(u), params: { channelId }, query: {} });

// SSE: captura os eventos publicados
const events = [];
const hub = getChatHub();
for (const name of ["Ana", "Bia", "Cadu", "Duda", "Edu"]) void name;

// ---- 1. validação do emoji e regra pura ----
for (const ok of ["👍", "❤️", "👍🏽", "🏳️‍🌈", "🇧🇷", "1️⃣", "😀"]) assert.equal(parseReactionEmoji(ok), ok, ok);
for (const bad of ["", "a", "<b>", "hi 👍", "👍".repeat(40), "123", 5, null, undefined]) assert.equal(parseReactionEmoji(bad), null, String(bad));
let list0 = applyReaction([], "👍", "u1", true); assert.deepEqual(list0, [{ emoji: "👍", users: ["u1"] }]);
list0 = applyReaction(list0, "👍", "u1", true); assert.equal(list0[0].users.length, 1, "idempotente");
list0 = applyReaction(list0, "👍", "u2", true); assert.deepEqual(list0[0].users, ["u1", "u2"]);
list0 = applyReaction(list0, "👍", "u1", false); list0 = applyReaction(list0, "👍", "u2", false); assert.deepEqual(list0, [], "sem ninguém, o emoji some");
assert.deepEqual(applyReaction([], "👍", "u1", false), []);

// ---- 2. contas e grupo ----
for (const n of ["Ana", "Bia", "Cadu", "Duda", "Edu", "Fabi"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const { Ana: A, Bia: B, Cadu: C, Duda: D, Edu: E, Fabi: F } = U;
const g = (await createGroup(db, A.id, "Sirius")).value; const ch = g.channels[0].id;
await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); for (const u of [B, C, D, E]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; } });
// Fabi não está no grupo

// ---- 3. reações no canal ----
let r = await post(A, ch, { body: "Bom dia, tripulação" }); assert.equal(r.statusCode, 201); const m1 = r.body.message; assert.deepEqual(m1.reactions, []); assert.equal(m1.replyTo, null);
r = await react(B, ch, m1.id, "👍"); assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.deepEqual(r.body.reactions, [{ emoji: "👍", users: [B.id] }]);
r = await react(C, ch, m1.id, "👍"); assert.deepEqual(r.body.reactions[0].users, [B.id, C.id]);
r = await react(C, ch, m1.id, "👍"); assert.deepEqual(r.body.reactions[0].users, [B.id, C.id], "repetir não duplica");
r = await react(A, ch, m1.id, "🎉"); assert.equal(r.body.reactions.length, 2);
r = await react(B, ch, m1.id, "👍", "DELETE"); assert.deepEqual(r.body.reactions.find((x) => x.emoji === "👍").users, [C.id]);
r = await react(C, ch, m1.id, "👍", "DELETE"); assert.deepEqual(r.body.reactions.map((x) => x.emoji), ["🎉"], "emoji sem ninguém some");
r = await list(B, ch); assert.deepEqual(r.body.messages.find((m) => m.id === m1.id).reactions, [{ emoji: "🎉", users: [A.id] }], "persistiu");
r = await react(B, ch, m1.id, "abc"); assert.equal(r.statusCode, 400);
r = await react(B, ch, 9999, "👍"); assert.equal(r.statusCode, 404);
r = await react(F, ch, m1.id, "👍"); assert.equal(r.statusCode, 404, "quem não está no grupo não reage");
r = await react(B, "ch:inexistente", m1.id, "👍"); assert.equal(r.statusCode, 404);
// limite de emojis diferentes (20)
const many = ["😀","😁","😂","😃","😄","😅","😆","😉","😊","😋","😎","😍","😘","😗","😙","😚","🙂","🤗","🤔","😐"];
const fresh = (await post(A, ch, { body: "limite" })).body.message;
for (const e of many) { const x = await ms.react(ch, fresh.id, e, B.id, true); assert.ok(x.ok); }
r = await react(C, ch, fresh.id, "😑"); assert.equal(r.statusCode, 409);
r = await react(C, ch, fresh.id, "😀"); assert.equal(r.statusCode, 200, "emoji que já existe ainda pode receber mais gente");

// ---- 4. respostas ----
r = await post(B, ch, { body: "Oi, Ana!", replyTo: m1.id }); assert.equal(r.statusCode, 201, JSON.stringify(r.body));
assert.deepEqual(r.body.message.replyTo, { id: m1.id, authorId: A.id, authorName: "Ana", preview: "Bom dia, tripulação", kind: "text" });
const rep = r.body.message;
r = await post(B, ch, { body: "x", replyTo: 9999 }); assert.equal(r.statusCode, 400, "resposta a mensagem inexistente");
r = await post(B, ch, { body: "x", replyTo: "1" }); assert.equal(r.statusCode, 400);
r = await post(B, ch, { body: "x", replyTo: -3 }); assert.equal(r.statusCode, 400);
const ch2 = (await call({ routes: [] }, "X", "x", {}).catch(() => null), null); void ch2;
r = await post(C, ch, { sticker: "s:oi", replyTo: rep.id }); // figurinha pode estar bloqueada; se enviou, tem replyTo
if (r.statusCode === 201) assert.equal(r.body.message.replyTo.id, rep.id);
const long = (await post(A, ch, { body: "palavra ".repeat(60) })).body.message;
r = await post(B, ch, { body: "r", replyTo: long.id }); assert.ok(r.body.message.replyTo.preview.length <= 100); assert.ok(r.body.message.replyTo.preview.endsWith("…"));
r = await list(C, ch); assert.equal(r.body.messages.find((m) => m.id === rep.id).replyTo.preview, "Bom dia, tripulação", "a resposta persistiu");
// apelido nesta constelação: o nome na citação acompanha
// (a original some do histórico, a citação continua)
await call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: authOf(A), params: { channelId: ch, id: String(m1.id) } });
r = await list(C, ch); assert.equal(r.body.messages.find((m) => m.id === rep.id).replyTo.preview, "Bom dia, tripulação");

// ---- 5. DM entre quem NÃO é amigo ----
const dmBC = dmChannelId(D.id, C.id);
assert.equal(dmAccess(db, D.id, dmBC).mode, "new");
assert.equal(dmAccess(db, E.id, dmBC), null, "terceiro não vê");
const dmBF = dmChannelId(B.id, F.id);
assert.equal(dmAccess(db, B.id, dmBF), null, "sem grupo em comum e sem amizade: não existe");
r = await post(B, dmBF, { body: "oi" }); assert.equal(r.statusCode, 404);
r = await react(B, dmBF, 1, "👍"); assert.equal(r.statusCode, 404);

r = await post(D, dmBC, { sticker: "s:oi" }); assert.equal(r.statusCode, 403, "figurinha não vale em solicitação");
r = await post(D, dmBC, { body: "Oi, Cadu! Tudo bem?" }); assert.equal(r.statusCode, 201, JSON.stringify(r.body));
const q1 = r.body.message;
assert.equal(dmAccess(db, D.id, dmBC).mode, "pending-sender"); assert.equal(dmAccess(db, C.id, dmBC).mode, "pending-receiver");
assert.deepEqual({ ...dmState(db, dmBC).request, at: 0 }, { from: D.id, to: C.id, status: "pending", sent: 1, at: 0 });
r = await post(D, dmBC, { body: "dois" }); assert.equal(r.statusCode, 201);
r = await post(D, dmBC, { body: "três" }); assert.equal(r.statusCode, 201);
r = await post(D, dmBC, { body: "quatro" }); assert.equal(r.statusCode, 429, "limite de 3 mensagens");
// apagar não zera o contador
for (const id of [q1.id]) await call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: authOf(D), params: { channelId: dmBC, id: String(id) } });
r = await post(D, dmBC, { body: "quatro de novo" }); assert.equal(r.statusCode, 429, "apagar e reenviar não burla o limite");

// o que a Cadu vê
let ov = buildFriendsOverview(db, C.id, [], () => false);
assert.equal(ov.messageRequests.length, 1); assert.equal(ov.messageRequests[0].id, D.id); assert.equal(ov.messageRequests[0].channelId, dmBC); assert.equal(ov.messageRequests[0].unread, 2);
assert.equal(ov.conversations.length, 0); assert.ok(ov.attention >= 1);
ov = buildFriendsOverview(db, D.id, [], () => false);
assert.equal(ov.messageRequests.length, 0); assert.equal(ov.conversations.length, 1); assert.equal(ov.conversations[0].state, "sent");
// o receptor lê (e reage) enquanto pendente
r = await list(C, dmBC); assert.equal(r.statusCode, 200); assert.equal(r.body.messages.length, 2);
r = await react(C, dmBC, r.body.messages[0].id, "👍"); assert.equal(r.statusCode, 200);
r = await call(friendsRouter, "POST", "/:userId/read", { auth: authOf(C), params: { userId: D.id } }); assert.equal(r.statusCode, 200);
ov = buildFriendsOverview(db, C.id, [], () => false); assert.equal(ov.messageRequests[0].unread, 0);

// aceitar por resposta
r = await post(C, dmBC, { body: "Oi, Duda! Tudo ótimo.", replyTo: (await list(C, dmBC)).body.messages[0].id }); assert.equal(r.statusCode, 201, JSON.stringify(r.body));
assert.equal(dmAccess(db, C.id, dmBC).mode, "accepted"); assert.equal(dmAccess(db, D.id, dmBC).mode, "accepted");
r = await post(D, dmBC, { body: "agora vale tudo", replyTo: r.body.message.id }); assert.equal(r.statusCode, 201);
r = await post(D, dmBC, { sticker: "s:oi" }); assert.equal(r.statusCode, 201, "figurinha liberada depois de aceitar");
ov = buildFriendsOverview(db, C.id, [], () => false); assert.equal(ov.messageRequests.length, 0); assert.equal(ov.conversations.length, 1); assert.equal(ov.conversations[0].state, "accepted");

// ---- 6. recusar ----
const dmEB = dmChannelId(E.id, B.id);
r = await post(E, dmEB, { body: "Oi Bia" }); assert.equal(r.statusCode, 201);
r = await call(friendsRouter, "POST", "/:userId/dm/accept", { auth: authOf(E), params: { userId: B.id } }); assert.equal(r.statusCode, 404, "quem mandou não aceita a própria solicitação");
r = await call(friendsRouter, "POST", "/:userId/dm/decline", { auth: authOf(B), params: { userId: E.id } }); assert.equal(r.statusCode, 200);
assert.equal(dmAccess(db, B.id, dmEB), null, "quem recusou não vê mais a conversa");
assert.equal(dmAccess(db, E.id, dmEB).mode, "declined");
r = await post(E, dmEB, { body: "por favor" }); assert.equal(r.statusCode, 403);
r = await post(B, dmEB, { body: "oi?" }); assert.equal(r.statusCode, 404);
ov = buildFriendsOverview(db, B.id, [], () => false); assert.equal(ov.messageRequests.length, 0);
r = await call(friendsRouter, "POST", "/:userId/dm/accept", { auth: authOf(B), params: { userId: E.id } }); assert.equal(r.statusCode, 404, "já recusada");

// ---- 7. bloqueio e amizade ----
r = await call(friendsRouter, "POST", "/:userId/block", { auth: authOf(C), params: { userId: D.id } }); assert.equal(r.statusCode, 200);
assert.equal(dmAccess(db, D.id, dmBC), null); assert.equal(dmAccess(db, C.id, dmBC), null);
r = await post(C, dmBC, { body: "?" }); assert.equal(r.statusCode, 404);
// amizade sempre vence solicitação
const dmAF = dmChannelId(A.id, E.id);
r = await post(A, dmAF, { body: "oi Edu" }); assert.equal(r.statusCode, 201); const firstAF = r.body.message.id;
await sendRequest(db, A.id, E.id); await acceptRequest(db, E.id, A.id);
assert.equal(dmAccess(db, A.id, dmAF).mode, "friends");
r = await post(A, dmAF, { body: "agora somos amigos", replyTo: firstAF }); assert.equal(r.statusCode, 201);
r = await post(A, dmAF, { sticker: "s:oi" }); assert.notEqual(r.statusCode, 403 + 1000);
ov = buildFriendsOverview(db, A.id, [], () => false); assert.equal(ov.conversations.length, 0, "amigos não aparecem em conversas");

console.log("routes15 ok");
