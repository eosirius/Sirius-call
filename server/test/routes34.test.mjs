import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore, getMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { readMessages, removeMessage, postMessage } from "../.test-build/chat/chat.js";
import { createGroup, deleteChannel, createChannel } from "../.test-build/groups/groups.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { webhooksRouter } from "../.test-build/routes/webhooks.js";
import { WEBHOOK_LIMITS, cleanWebhookName, createWebhook, deleteWebhook, findWebhook, listWebhooks, regenerateWebhook, hashToken } from "../.test-build/groups/webhooks.js";
import { webhookDisplayName } from "../.test-build/chat/webhookPost.js";
import { getChatHub } from "../.test-build/chat/hub.js";

// ---------- nomes ----------
assert.equal(cleanWebhookName("  GitHub   Deploys "), "GitHub Deploys");
assert.equal(cleanWebhookName("@everyone"), "everyone", "sem @");
assert.equal(cleanWebhookName("a\u0000b\nc"), "a b c");
for (const bad of ["", "   ", "@", 5, null, "x".repeat(33)]) assert.equal(cleanWebhookName(bad), null, String(bad));
assert.equal(webhookDisplayName("CI", undefined), "CI [bot]"); assert.equal(webhookDisplayName("CI", "Render"), "Render [bot]");
assert.equal(webhookDisplayName("CI", "@@"), "CI [bot]", "nome inválido volta ao do webhook"); assert.equal(webhookDisplayName("CI", "Olga"), "Olga [bot]", "sempre com [bot]");

const dir = await mkdtemp(path.join(os.tmpdir(), "e34-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
for (const n of ["Olga", "Ana", "Beto"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A, B] = [au(U.Olga), au(U.Ana), au(U.Beto)];
const g = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g.channels[0].id;
await db.update((d) => {
  const gr = d.groups.find((x) => x.id === g.id);
  for (const u of [U.Ana, U.Beto]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; }
  gr.moderatorIds = [U.Beto.id];
});
const group = () => db.get().groups.find((x) => x.id === g.id);
const T = Date.now();

// ---------- só o Comandante gerencia ----------
for (const [who, label] of [[U.Ana, "Tripulante"], [U.Beto, "Oficial"]]) {
  assert.equal((await createWebhook(db, who.id, g.id, ch, "CI", T)).error, "forbidden", `${label} não cria`);
  assert.equal(listWebhooks(db, who.id, g.id).error, "forbidden");
}
assert.equal((await createWebhook(db, "ninguem", g.id, ch, "CI", T)).error, "not-found", "quem não é do grupo");
assert.equal((await createWebhook(db, U.Olga.id, g.id, "canal-fantasma", "CI", T)).error, "not-found");
assert.equal((await createWebhook(db, U.Olga.id, g.id, ch, "@", T)).error, "bad-input");
let r = await createWebhook(db, U.Olga.id, g.id, ch, "GitHub", T);
assert.ok(r.ok, JSON.stringify(r));
const { webhook, token } = r.value;
assert.match(webhook.id, /^[a-f0-9]{16}$/); assert.match(token, /^[A-Za-z0-9_-]{43}$/);
assert.ok(!JSON.stringify(webhook).includes(token), "a visão não leva o token");
const stored = group().webhooks[0];
assert.equal(stored.tokenHash, hashToken(token)); assert.ok(!JSON.stringify(db.get()).includes(token), "o token não fica gravado em lugar nenhum do banco");
assert.equal(group().audit.at(-1).action, "webhook.create");
assert.ok(!JSON.stringify(group().audit).includes(token), "nem no registro");
const listed = listWebhooks(db, U.Olga.id, g.id).value; assert.equal(listed.length, 1); assert.ok(!("tokenHash" in listed[0]));

// ---------- achar pelo endereço ----------
assert.ok(findWebhook(db, webhook.id, token));
assert.equal(findWebhook(db, webhook.id, token.slice(0, 42) + (token.endsWith("A") ? "B" : "A")), null, "token errado");
assert.equal(findWebhook(db, "0".repeat(16), token), null, "id errado");
for (const bad of [undefined, null, 5, "", "../x", token + "x", ["a"], { a: 1 }]) assert.equal(findWebhook(db, webhook.id, bad), null, `token ${JSON.stringify(bad)}`);
for (const bad of [undefined, null, 5, "", webhook.id.toUpperCase(), webhook.id + "0"]) assert.equal(findWebhook(db, bad, token), null, `id ${JSON.stringify(bad)}`);

// ---------- rota pública ----------
const realNow = Date.now.bind(Date);
async function hit(params, body, ip = "1.1.1.1") {
  const route = webhooksRouter.routes.find((x) => x.method === "POST" && x.path === "/:id/:token"); assert.ok(route);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.set = (k, v) => ((res.headers[k] = v), res);
  const req = { params, body, ip, headers: {}, query: {} };
  return new Promise((resolve, reject) => { res.json = (v) => ((res.body = v), resolve(res), res); Promise.resolve(route.handlers[0](req, res, (e) => (e ? reject(e) : resolve(res)))).catch(reject); });
}
const events = []; const hub = getChatHub(); const origPublish = hub.publish.bind(hub); hub.publish = (rec, type, payload) => { events.push({ rec: [...rec], type, payload }); return origPublish(rec, type, payload); };
r = await hit({ id: webhook.id, token }, { content: "Deploy ok ✅" });
assert.equal(r.statusCode, 201, JSON.stringify(r.body)); assert.ok(r.body.id > 0);
const msgs = (await readMessages(db, getMessageStore(), U.Ana.id, ch, {})).value.messages;
assert.equal(msgs.length, 1); assert.equal(msgs[0].body, "Deploy ok ✅"); assert.equal(msgs[0].authorName, "GitHub [bot]"); assert.equal(msgs[0].authorId, `wh_${webhook.id}`);
assert.equal(msgs[0].avatar, null, "sem avatar de conta"); assert.deepEqual(msgs[0].mentionTags, []);
const ev = events.find((e) => e.type === "message"); assert.ok(ev, "chegou ao vivo (SSE)"); assert.deepEqual(ev.rec.sort(), [...group().memberIds].sort(), "só os membros do grupo recebem");
// username personalizado, sempre com [bot]
r = await hit({ id: webhook.id, token }, { content: "oi", username: "Render" }); assert.equal(r.statusCode, 201);
assert.equal((await readMessages(db, getMessageStore(), U.Ana.id, ch, {})).value.messages.at(-1).authorName, "Render [bot]");
// não consegue @todos nem @cargo, e não vira ninguém
r = await hit({ id: webhook.id, token }, { content: "@todos atenção @Ana" }); assert.equal(r.statusCode, 201);
const mention = (await readMessages(db, getMessageStore(), U.Ana.id, ch, {})).value.messages.at(-1);
assert.deepEqual(mention.mentionTags, [], "@todos não vale para webhook"); assert.deepEqual(mention.mentions.map((m) => m.name), ["Ana"], "menção direta vale");
// comando de barra NÃO executa
r = await hit({ id: webhook.id, token }, { content: "/roll 2d6" }); assert.equal(r.statusCode, 201);
assert.equal((await readMessages(db, getMessageStore(), U.Ana.id, ch, {})).value.messages.at(-1).body, "/roll 2d6");
// corpo ruim
r = await hit({ id: webhook.id, token }, {}); assert.equal(r.statusCode, 400);
r = await hit({ id: webhook.id, token }, { content: "   " }); assert.equal(r.statusCode, 400);
r = await hit({ id: webhook.id, token }, { content: 42 }); assert.equal(r.statusCode, 400);
r = await hit({ id: webhook.id, token }, { content: "x".repeat(2001) }); assert.equal(r.statusCode, 400); assert.match(r.body.error, /limite/);
// limite por minuto: 10 por webhook (já foram 4 aceitas + as ruins contam também)
let limited = null; for (let i = 0; i < 12 && !limited; i++) { const x = await hit({ id: webhook.id, token }, { content: "m" + i }); if (x.statusCode === 429) limited = x; }
assert.ok(limited, "429 por excesso"); assert.equal(limited.headers["Retry-After"], "10");
// token errado: sempre 404 igual, e o IP é bloqueado depois de 20 erros
const wrong = await hit({ id: webhook.id, token: "A".repeat(43) }, { content: "x" }, "9.9.9.9"); const nope = await hit({ id: "f".repeat(16), token }, { content: "x" }, "9.9.9.9");
assert.equal(wrong.statusCode, 404); assert.deepEqual(wrong.body, nope.body, "mesma resposta para id e token errados");
for (let i = 0; i < 25; i++) await hit({ id: webhook.id, token: "B".repeat(43) }, {}, "9.9.9.9");
assert.equal((await hit({ id: webhook.id, token: "B".repeat(43) }, {}, "9.9.9.9")).statusCode, 429, "IP bloqueado");
assert.equal((await hit({ id: webhook.id, token }, { content: "x" }, "9.9.9.9")).statusCode, 429, "bloqueado mesmo com o token certo (ataque em andamento)");

// ---------- moderação e limpeza ----------
const list = (await readMessages(db, getMessageStore(), U.Ana.id, ch, {})).value.messages; const first = list[0];
r = await removeMessage(db, getMessageStore(), U.Ana.id, ch, first.id); assert.equal(r.ok, false, "Tripulante não apaga mensagem de webhook");
r = await removeMessage(db, getMessageStore(), U.Beto.id, ch, first.id); assert.ok(r.ok, "Oficial apaga (autor tem nível 0)");
r = await removeMessage(db, getMessageStore(), U.Olga.id, ch, list[1].id); assert.ok(r.ok, "Comandante apaga");

// regenerar: o antigo para na hora
r = await regenerateWebhook(db, U.Ana.id, g.id, webhook.id, T); assert.equal(r.error, "forbidden");
r = await regenerateWebhook(db, U.Olga.id, g.id, "0".repeat(16), T); assert.equal(r.error, "not-found");
r = await regenerateWebhook(db, U.Olga.id, g.id, webhook.id, T + 1); assert.ok(r.ok); const token2 = r.value.token; assert.notEqual(token2, token);
assert.equal(findWebhook(db, webhook.id, token), null, "token velho morreu"); assert.ok(findWebhook(db, webhook.id, token2));
assert.equal(group().audit.at(-1).action, "webhook.regenerate");

// limites
for (let i = 1; i < WEBHOOK_LIMITS.perChannel; i++) assert.ok((await createWebhook(db, U.Olga.id, g.id, ch, "h" + i, T)).ok);
assert.equal((await createWebhook(db, U.Olga.id, g.id, ch, "demais", T)).error, "webhook-limit", "10 por canal");
// apagar o canal leva os webhooks junto
const extra = (await createChannel(db, U.Olga.id, g.id, "Outro", T)).value;
assert.ok((await createWebhook(db, U.Olga.id, g.id, extra.id, "do outro", T)).ok);
assert.ok((await deleteChannel(db, U.Olga.id, g.id, extra.id, T)).ok);
assert.ok(!group().webhooks.some((w) => w.channelId === extra.id), "webhooks do canal apagado sumiram");
// apagar webhook
assert.equal((await deleteWebhook(db, U.Ana.id, g.id, webhook.id, T)).error, "forbidden");
assert.ok((await deleteWebhook(db, U.Olga.id, g.id, webhook.id, T)).ok); assert.equal(findWebhook(db, webhook.id, token2), null);
assert.equal((await deleteWebhook(db, U.Olga.id, g.id, webhook.id, T)).error, "not-found");
assert.equal(group().audit.at(-1).action, "webhook.delete");
// canal sumido => o endereço deixa de funcionar (id/ token certos, canal não)
r = await createWebhook(db, U.Olga.id, g.id, ch, "tmp", T); const tmp = r.value;
await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); gr.channels.push({ id: "ghost", name: "x", createdAt: 1 }); gr.webhooks.find((w) => w.id === tmp.webhook.id).channelId = "ghost"; gr.channels = gr.channels.filter((c) => c.id !== "ghost"); });
assert.equal(findWebhook(db, tmp.webhook.id, tmp.token), null, "canal inexistente = webhook inválido");

// ---------- rotas de gestão (Comandante) ----------
async function call(m, p, req) {
  const route = groupsRouter.routes.find((x) => x.method === m && x.path === p); assert.ok(route, `${m} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.set = () => res; let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (v) => ((res.body = v), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const R = (m, p, auth, params, body = {}) => call(m, p, { auth, params: { groupId: g.id, ...params }, body, query: {}, headers: {}, header: () => "" });
r = await R("GET", "/:groupId/webhooks", A, {}); assert.equal(r.statusCode, 403);
r = await R("GET", "/:groupId/webhooks", O, {}); assert.equal(r.statusCode, 200); assert.ok(Array.isArray(r.body.webhooks)); assert.equal(r.body.limits.perChannel, 10); assert.ok(!JSON.stringify(r.body).includes("tokenHash"));
r = await R("POST", "/:groupId/channels/:channelId/webhooks", B, { channelId: ch }, { name: "x" }); assert.equal(r.statusCode, 403);
// a esta altura o canal ch já está cheio (10), então uso outro canal para a criação ok
const c2 = (await createChannel(db, U.Olga.id, g.id, "Avisos", T)).value;
r = await R("POST", "/:groupId/channels/:channelId/webhooks", O, { channelId: c2.id }, { name: "Alertas" }); assert.equal(r.statusCode, 201, JSON.stringify(r.body));
assert.equal(r.body.path, `/api/webhooks/${r.body.webhook.id}/${r.body.token}`);
const made = r.body;
while (group().webhooks.filter((w) => w.channelId === ch).length < WEBHOOK_LIMITS.perChannel) assert.ok((await createWebhook(db, U.Olga.id, g.id, ch, "enche", T)).ok);
r = await R("POST", "/:groupId/channels/:channelId/webhooks", O, { channelId: ch }, { name: "cheio" }); assert.equal(r.statusCode, 409); assert.match(r.body.error, /Limite de webhooks/);
r = await R("POST", "/:groupId/channels/:channelId/webhooks", O, { channelId: c2.id }, { name: "" }); assert.equal(r.statusCode, 400);
r = await R("POST", "/:groupId/webhooks/:webhookId/regenerate", O, { webhookId: made.webhook.id }); assert.equal(r.statusCode, 200); assert.notEqual(r.body.token, made.token);
r = await R("DELETE", "/:groupId/webhooks/:webhookId", A, { webhookId: made.webhook.id }); assert.equal(r.statusCode, 403);
r = await R("DELETE", "/:groupId/webhooks/:webhookId", O, { webhookId: made.webhook.id }); assert.equal(r.statusCode, 200);
r = await R("DELETE", "/:groupId/webhooks/:webhookId", O, { webhookId: made.webhook.id }); assert.equal(r.statusCode, 404);
hub.publish = origPublish; Date.now = realNow;
console.log(JSON.stringify({ msg: "routes34 ok" }));
