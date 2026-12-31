import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore, getMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, postSticker, reactToMessage, readMessages } from "../.test-build/chat/chat.js";
import { createThread } from "../.test-build/chat/threads.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { buildGroupViews } from "../.test-build/groups/view.js";
import { listMembers } from "../.test-build/groups/members.js";
import { callAccessOf } from "../.test-build/services/groupAccess.js";
import { permissionsOf, standingOf } from "../.test-build/groups/roles.js";
import { activeTimeout, clearMemberTimeout, formatDuration, resetSlowmodeMemory, setChannelSlowmode, setMemberTimeout, SLOWMODE_OPTIONS, TIMEOUT_LIMITS } from "../.test-build/groups/moderation.js";
import { cleanDomain, cleanWord, countMentions, evaluateAutomod, findHeld, finishHeld, linkHosts, parseRule, resetAutomodMemory, setAutomodRule, deleteAutomodRule, listHeld } from "../.test-build/groups/automod.js";
import { postHeldMessage } from "../.test-build/chat/chat.js";

const MIN = 60_000;
// ---------- regras puras ----------
assert.equal(formatDuration(5000), "5 s"); assert.equal(formatDuration(5 * MIN), "5 min"); assert.equal(formatDuration(90 * MIN), "1 h 30 min"); assert.equal(formatDuration(3 * 86_400_000), "3 d");
assert.equal(cleanWord("  BÁNANA "), "banana"); assert.equal(cleanWord("a"), null); assert.equal(cleanWord("**"), null); assert.equal(cleanWord("x*y*z*w*"), null, "no máximo 3 asteriscos"); assert.equal(cleanWord("fest**"), "fest*"); assert.equal(cleanWord("a(b)"), null);
assert.equal(cleanDomain("https://www.YouTube.com/watch?v=1"), "youtube.com"); assert.equal(cleanDomain("semponto"), null); assert.equal(cleanDomain(5), null);
assert.deepEqual(linkHosts("olha https://www.a.com/x e b.com.br/y, e c.io"), ["a.com", "b.com.br", "c.io"]);
assert.deepEqual(linkHosts("fim.amanhã e a@b.com"), [], "não confunde frase nem e-mail"); 
assert.equal(countMentions("@a @b, (@c) e a@b.com"), 3);
assert.equal(parseRule("words", { words: ["ok", 5] }), null); assert.equal(parseRule("spam", { count: 1 }), null); assert.equal(parseRule("spam", { action: "timeout", durationMs: 1000 }), null);
assert.equal(parseRule("spam", {}).action, "timeout"); assert.equal(parseRule("spam", {}).durationMs, 600000); assert.equal(parseRule("new-users", { hours: 0 }), null); assert.equal(parseRule("new-users", { hours: 24 }).action, "delete");

// ---------- cenário ----------
const dir = await mkdtemp(path.join(os.tmpdir(), "e25-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
for (const n of ["Olga", "Ana", "Beto", "Cris", "Dora"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A, B, C, D] = [au(U.Olga), au(U.Ana), au(U.Beto), au(U.Cris), au(U.Dora)];
const g = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g.channels[0].id;
const OLD = Date.now() - 10 * 86_400_000;
await db.update((d) => {
  const gr = d.groups.find((x) => x.id === g.id);
  for (const u of [U.Ana, U.Beto, U.Cris, U.Dora]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; }
  gr.moderatorIds = [U.Beto.id];
  gr.roles = [{ id: "rol_mod", name: "Guarda", color: null, icon: null, hoist: false, mentionable: false, permissions: ["members.timeout"], createdAt: 1 }];
  gr.roleAssignments = { [U.Cris.id]: ["rol_mod"] };
  for (const u of d.users) if (u.username !== "Dora") u.createdAt = OLD; // Dora é a conta nova
});
const group = () => db.get().groups.find((x) => x.id === g.id);
const T = Date.now();
const post = (a, text, now) => postMessage(db, getMessageStore(), a, ch, text, undefined, undefined, now);

// ---------- permissões ----------
assert.ok(permissionsOf(standingOf(group(), U.Beto.id)).includes("members.timeout"), "Oficial tem timeout");
assert.ok(!permissionsOf(standingOf(group(), U.Ana.id)).includes("members.timeout"), "Tripulante não");
assert.ok(permissionsOf(standingOf(group(), U.Cris.id)).includes("members.timeout"), "cargo com a permissão");

// ---------- TIMEOUT ----------
for (const bad of [59_000, TIMEOUT_LIMITS.maxMs + 1, "300000", 1.5, NaN, null]) assert.equal((await setMemberTimeout(db, U.Olga.id, g.id, U.Ana.id, bad, null, T)).error, "bad-input", `duração ${String(bad)}`);
assert.equal((await setMemberTimeout(db, U.Ana.id, g.id, U.Beto.id, 5 * MIN, null, T)).error, "forbidden", "Tripulante não dá timeout");
assert.equal((await setMemberTimeout(db, U.Olga.id, g.id, U.Olga.id, 5 * MIN, null, T)).error, "self");
assert.equal((await setMemberTimeout(db, U.Beto.id, g.id, U.Olga.id, 5 * MIN, null, T)).error, "hierarchy", "Oficial não pune o Comandante");
assert.equal((await setMemberTimeout(db, U.Cris.id, g.id, U.Beto.id, 5 * MIN, null, T)).error, "hierarchy", "cargo não pune Oficial");
assert.equal((await setMemberTimeout(db, U.Olga.id, g.id, "ninguem", 5 * MIN, null, T)).error, "not-found");
let r = await setMemberTimeout(db, U.Cris.id, g.id, U.Ana.id, 5 * MIN, "  muito\nbarulho  ", T);
assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.value.until, T + 5 * MIN);
assert.equal(group().timeouts[U.Ana.id].reason, "muito barulho"); assert.equal(group().timeouts[U.Ana.id].by, U.Cris.id);
assert.equal(activeTimeout(group(), U.Ana.id, T + 4 * MIN).until, T + 5 * MIN); assert.equal(activeTimeout(group(), U.Ana.id, T + 5 * MIN), null, "acabou");
// efeito no chat
const accessNow = Date.now(); // o timeout foi gravado a partir de T (agora): para o chat usamos o relógio real
r = await post(A, "oi", T + MIN); assert.equal(r.ok, false); assert.equal(r.error, "timeout"); assert.match(r.message, /timeout.*4 min/);
r = await postSticker(db, getMessageStore(), A, ch, "s:rigel-serio", undefined, undefined, T + MIN); assert.equal(r.error, "timeout");
const origin = (await post(O, "mensagem da Olga", T + 1)).value.message;
r = await reactToMessage(db, getMessageStore(), U.Ana.id, ch, origin.id, "👍", true); assert.equal(r.error, "timeout", "não reage");
r = await createThread(db, getMessageStore(), U.Ana.id, ch, origin.id, undefined, T + MIN); assert.equal(r.error, "timeout", "não abre tópico");
// chamada
assert.deepEqual(callAccessOf(group(), U.Ana.id, T + MIN), { connect: false, speak: false, video: false });
assert.equal(callAccessOf(group(), U.Beto.id, T + MIN).connect, true);
assert.equal(callAccessOf(group(), U.Ana.id, T + 6 * MIN).connect, true, "depois do fim volta");
// visões
const view = buildGroupViews(db.get().groups, [], U.Ana.id)[0]; assert.ok(view.myTimeoutUntil > Date.now() - 1 || view.myTimeoutUntil === null);
const members = listMembers(db, U.Olga.id, g.id, { rooms: [], isOnline: () => true }).value;
const ana = members.find((m) => m.id === U.Ana.id); const beto = members.find((m) => m.id === U.Beto.id); const olga = members.find((m) => m.id === U.Olga.id);
assert.equal(ana.canTimeout, true); assert.equal(olga.canTimeout, false); assert.equal(beto.canTimeout, true);
const anaView = listMembers(db, U.Ana.id, g.id, { rooms: [], isOnline: () => true }).value; assert.equal(anaView.find((m) => m.id === U.Beto.id).canTimeout, false, "sem permissão não vê o botão");
// fim e remoção antecipada
r = await post(A, "oi de novo", T + 6 * MIN); assert.ok(r.ok, JSON.stringify(r));
await setMemberTimeout(db, U.Olga.id, g.id, U.Ana.id, 10 * MIN, null, T + 7 * MIN);
r = await clearMemberTimeout(db, U.Beto.id, g.id, U.Ana.id, T + 8 * MIN); assert.ok(r.ok); assert.equal(r.value.cleared, true);
r = await clearMemberTimeout(db, U.Beto.id, g.id, U.Ana.id, T + 8 * MIN); assert.equal(r.value.cleared, false, "repetir não quebra");
assert.equal(group().timeouts, undefined, "sem timeouts guardados");
assert.ok(group().audit.some((e) => e.action === "member.timeout" && e.detail.includes("5 min · muito barulho")));
assert.ok(group().audit.some((e) => e.action === "member.untimeout"));
// persistência: está no dado do grupo (arquivo/Postgres jsonb)
await setMemberTimeout(db, U.Olga.id, g.id, U.Dora.id, 60 * MIN, null, T + 9 * MIN);
assert.equal(JSON.parse(JSON.stringify(db.get())).groups[0].timeouts[U.Dora.id].until, T + 69 * MIN);
await clearMemberTimeout(db, U.Olga.id, g.id, U.Dora.id, T + 9 * MIN);

// ---------- MODO LENTO ----------
resetSlowmodeMemory();
assert.equal((await setChannelSlowmode(db, U.Ana.id, g.id, ch, 30_000, T)).error, "forbidden", "sem channels.edit");
assert.equal((await setChannelSlowmode(db, U.Olga.id, g.id, ch, 12_345, T)).error, "bad-input");
assert.equal((await setChannelSlowmode(db, U.Olga.id, g.id, "x", 30_000, T)).error, "not-found");
assert.ok((await setChannelSlowmode(db, U.Olga.id, g.id, ch, 30_000, T)).ok);
assert.equal(group().channels[0].slowmodeMs, 30_000);
assert.equal(buildGroupViews(db.get().groups, [], U.Ana.id)[0].channels[0].slowmodeMs, 30_000);
const S = T + 100 * MIN;
r = await post(A, "um", S); assert.ok(r.ok);
r = await post(A, "dois", S + 10_000); assert.equal(r.error, "slowmode"); assert.equal(r.retryAfterMs, 20_000); assert.match(r.message, /20 s/);
r = await postSticker(db, getMessageStore(), A, ch, "s:rigel-serio", undefined, undefined, S + 10_000); assert.equal(r.error, "slowmode", "figurinha também");
const th = (await createThread(db, getMessageStore(), U.Beto.id, ch, origin.id, undefined, S)).value.thread;
r = await postMessage(db, getMessageStore(), A, ch, "no tópico", undefined, th.id, S + 10_000); assert.equal(r.error, "slowmode", "o tópico herda o do canal");
r = await post(B, "b1", S + 11_000); assert.ok(r.ok); r = await post(B, "b2", S + 11_001); assert.ok(r.ok, "Oficial passa por cima do modo lento");
r = await post(O, "o1", S + 11_002); assert.ok(r.ok); r = await post(O, "o2", S + 11_003); assert.ok(r.ok, "Comandante também");
r = await post(C, "c1", S + 11_004); assert.ok(r.ok); r = await post(C, "c2", S + 11_005); assert.equal(r.error, "slowmode", "cargo sem messages.moderate segue o modo lento");
r = await post(A, "tres", S + 30_000); assert.ok(r.ok, "passado o intervalo");
r = await post(A, "falha", S + 31_000); assert.equal(r.error, "slowmode");
assert.ok((await setChannelSlowmode(db, U.Olga.id, g.id, ch, 0, T)).ok); assert.equal(group().channels[0].slowmodeMs, undefined);
r = await post(A, "livre", S + 31_500); assert.ok(r.ok, "desligado");
assert.ok(group().audit.some((e) => e.action === "channel.slowmode" && e.detail.includes("30 s")) && group().audit.some((e) => e.action === "channel.slowmode" && e.detail.includes("desligado")));
assert.deepEqual([...SLOWMODE_OPTIONS], [0, 5000, 10000, 30000, 60000, 300000, 600000, 1800000]);

// ---------- AUTOMOD ----------
resetAutomodMemory(); resetSlowmodeMemory();
assert.equal((await setAutomodRule(db, U.Ana.id, g.id, "words", { words: ["banana"] }, T)).error, "forbidden");
assert.equal((await setAutomodRule(db, U.Olga.id, g.id, "words", { words: [5] }, T)).error, "bad-input");
assert.ok((await setAutomodRule(db, U.Beto.id, g.id, "words", { enabled: true, words: ["banana", "fest*", "", "Banana"], action: "delete" }, T)).ok, "Oficial configura (messages.moderate)");
assert.deepEqual(group().automod.rules[0].words, ["banana", "fest*"]);
const U0 = T + 200 * MIN;
r = await post(A, "eu amo BANANA!", U0); assert.equal(r.error, "automod"); assert.match(r.message, /palavra bloqueada/); assert.equal(r.timedOutGroupId, undefined);
assert.equal((await readMessages(db, getMessageStore(), U.Ana.id, ch, { limit: 100 })).value.messages.some((m) => m.body.includes("BANANA")), false, "a mensagem nem saiu");
r = await post(A, "Bánana madura", U0 + 1000); assert.equal(r.error, "automod", "sem acento");
r = await post(A, "festival hoje", U0 + 2000); assert.equal(r.error, "automod", "curinga");
r = await post(A, "bananada de goiaba", U0 + 3000); assert.ok(r.ok, "palavra inteira: bananada passa");
r = await post(O, "banana do Comandante", U0 + 4000); assert.ok(r.ok, "Comandante isento");
r = await post(B, "banana do oficial", U0 + 5000); assert.ok(r.ok, "Oficial isento");
const trig = group().audit.filter((e) => e.action === "automod.trigger");
assert.equal(trig.length, 1, "3 disparos da mesma regra em 1 min: 1 linha no registro"); assert.equal(trig[0].actorName, "AutoMod"); assert.equal(trig[0].targetName, "Ana"); assert.match(trig[0].detail, /palavras bloqueadas · apagada · «eu amo BANANA!»/);
r = await post(A, "outra banana", U0 + 70_000); assert.equal(group().audit.filter((e) => e.action === "automod.trigger").length, 2, "passado 1 min registra de novo");
// alerta: passa mas registra
await setAutomodRule(db, U.Olga.id, g.id, "words", { words: ["pipoca"], action: "alert" }, T);
r = await post(A, "quero pipoca", U0 + 80_000); assert.ok(r.ok, "alerta deixa passar"); assert.ok(group().audit.some((e) => e.action === "automod.alert"));
// links
await setAutomodRule(db, U.Olga.id, g.id, "links", { allowedDomains: ["https://youtube.com/x", "github.com"] }, T);
const L = U0 + 100_000; let k = 0; const lp = (txt) => post(A, txt, L + 1000 * ++k);
assert.ok((await lp("veja https://www.youtube.com/watch?v=1")).ok); assert.ok((await lp("m.youtube.com/x")).ok, "subdomínio"); assert.ok((await lp("repo em github.com/a/b")).ok);
assert.equal((await lp("https://evil.com/x")).error, "automod"); assert.equal((await lp("youtube.com.evil.com")).error, "automod", "domínio parecido não vale");
assert.equal((await lp("texto.com solto")).error, "automod"); assert.ok((await lp("sem link nenhum. fim.amanhã")).ok);
// menções
await setAutomodRule(db, U.Olga.id, g.id, "mentions", { max: 2, action: "delete" }, T);
const Mn = L + 100_000;
assert.ok((await post(A, "@Beto @Cris oi", Mn)).ok); assert.equal((await post(A, "@Beto @Cris @Dora oi", Mn + 1000)).error, "automod");
await deleteAutomodRule(db, U.Olga.id, g.id, "mentions"); assert.equal(group().automod.rules.some((x) => x.type === "mentions"), false);
// spam -> timeout automático
resetAutomodMemory();
await setAutomodRule(db, U.Olga.id, g.id, "spam", { count: 3, windowSec: 10, action: "timeout", durationMs: 10 * MIN }, T);
const Sp = Mn + 100_000;
assert.ok((await post(C, "s1", Sp)).ok); assert.ok((await post(C, "s2", Sp + 1000)).ok);
r = await post(C, "s3", Sp + 2000); assert.equal(r.error, "automod"); assert.equal(r.timedOutGroupId, g.id); assert.match(r.message, /spam/);
assert.equal(group().timeouts[U.Cris.id].until, Sp + 2000 + 10 * MIN); assert.equal(group().timeouts[U.Cris.id].by, "automod");
r = await post(C, "depois", Sp + 3000); assert.equal(r.error, "timeout", "ficou em timeout");
assert.equal(callAccessOf(group(), U.Cris.id, Sp + 3000).connect, false, "e sem chamada");
assert.ok((await post(C, "voltei", Sp + 2000 + 10 * MIN + 1)).ok, "depois do fim escreve de novo");
await clearMemberTimeout(db, U.Olga.id, g.id, U.Cris.id, Sp);
// espaçar mensagens não é spam
resetAutomodMemory();
for (let i = 0; i < 6; i++) assert.ok((await post(A, `m${i}`, Sp + 200_000 + i * 6000)).ok);
// contas novas: retém para revisão
await setAutomodRule(db, U.Olga.id, g.id, "new-users", { hours: 24 }, T);
const N = Sp + 1_000_000;
r = await post(D, "Oi pessoal, cheguei agora", N); assert.equal(r.ok, false); assert.equal(r.error, "held"); assert.match(r.message, /revisão/);
assert.equal(group().automod.held.length, 1); assert.equal(group().automod.held[0].body, "Oi pessoal, cheguei agora"); assert.equal(group().automod.held[0].channelName, "Geral");
assert.equal((await readMessages(db, getMessageStore(), U.Dora.id, ch, { limit: 100 })).value.messages.some((m) => m.body.includes("cheguei agora")), false);
r = await postSticker(db, getMessageStore(), D, ch, "s:rigel-serio", undefined, undefined, N + 1000); assert.ok(r.ok, "figurinha de conta nova passa");
r = await post(A, "conta antiga escreve normal", N + 2000); assert.ok(r.ok);
assert.equal(listHeld(db, U.Ana.id, g.id).error, "forbidden"); assert.equal(listHeld(db, U.Beto.id, g.id).value.length, 1);
const heldId = group().automod.held[0].id;
assert.equal(findHeld(db, U.Ana.id, g.id, heldId).error, "forbidden"); assert.equal(findHeld(db, U.Beto.id, g.id, "nada").error, "not-found");
r = await postHeldMessage(db, getMessageStore(), findHeld(db, U.Beto.id, g.id, heldId).value, N + 5000); assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.value.message.authorName, "Dora"); assert.equal(r.value.message.body, "Oi pessoal, cheguei agora");
r = await finishHeld(db, U.Beto.id, g.id, heldId, true, N + 5000); assert.ok(r.ok); assert.equal(group().automod.held.length, 0);
assert.ok(group().audit.some((e) => e.action === "automod.review" && e.detail.startsWith("aprovada")));
assert.equal((await finishHeld(db, U.Beto.id, g.id, heldId, true)).error, "not-found", "já decidida");
// a fila tem teto
for (let i = 0; i < 55; i++) await post(D, `retida ${i}`, N + 10_000 + i * 70_000);
assert.equal(group().automod.held.length, 50); assert.equal(group().automod.held.at(-1).body, "retida 54"); assert.equal(group().automod.held[0].body, "retida 5");
// regra desligada não vale
await setAutomodRule(db, U.Olga.id, g.id, "new-users", { enabled: false, hours: 24 }, T);
assert.ok((await post(D, "agora passa", N + 100_000_000)).ok);

// ---------- rotas ----------
const realNow = Date.now.bind(Date); let skew = 0; Date.now = () => realNow() + skew;
async function call(m, p, req) {
  skew += 11_000;
  const route = groupsRouter.routes.find((x) => x.method === m && x.path === p); assert.ok(route, `${m} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.set = () => res; let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (v) => ((res.body = v), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const R = (m, p, auth, params, body = {}) => call(m, p, { auth, params: { groupId: g.id, ...params }, body, query: {}, headers: {}, header: () => "" });
r = await R("POST", "/:groupId/members/:userId/timeout", A, { userId: U.Beto.id }, { durationMs: 5 * MIN }); assert.equal(r.statusCode, 403);
r = await R("POST", "/:groupId/members/:userId/timeout", B, { userId: U.Dora.id }, { durationMs: 10 }); assert.equal(r.statusCode, 400);
r = await R("POST", "/:groupId/members/:userId/timeout", B, { userId: U.Dora.id }, { durationMs: 5 * MIN, reason: "calma" }); assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.ok(r.body.until > 0);
r = await R("DELETE", "/:groupId/members/:userId/timeout", B, { userId: U.Dora.id }); assert.equal(r.statusCode, 200); assert.equal(r.body.cleared, true);
r = await R("PATCH", "/:groupId/channels/:channelId", A, { channelId: ch }, { slowmodeMs: 5000 }); assert.equal(r.statusCode, 403);
r = await R("PATCH", "/:groupId/channels/:channelId", O, { channelId: ch }, { slowmodeMs: 7 }); assert.equal(r.statusCode, 400);
r = await R("PATCH", "/:groupId/channels/:channelId", O, { channelId: ch }, {}); assert.equal(r.statusCode, 400);
r = await R("PATCH", "/:groupId/channels/:channelId", O, { channelId: ch }, { slowmodeMs: 5000 }); assert.equal(r.statusCode, 200); assert.deepEqual([r.body.channel.id, r.body.channel.name, r.body.channel.slowmodeMs], [ch, "Geral", 5000]);
r = await R("PATCH", "/:groupId/channels/:channelId", O, { channelId: ch }, { name: "Praça", slowmodeMs: 0 }); assert.equal(r.statusCode, 200); assert.deepEqual([r.body.channel.id, r.body.channel.name, r.body.channel.slowmodeMs], [ch, "Praça", 0]);
r = await R("GET", "/:groupId/automod", A, {}); assert.equal(r.statusCode, 403);
r = await R("GET", "/:groupId/automod", B, {}); assert.equal(r.statusCode, 200); assert.ok(Array.isArray(r.body.rules) && Array.isArray(r.body.held)); assert.equal(r.body.limits.held, 50);
r = await R("PUT", "/:groupId/automod/rules/:type", B, { type: "bogus" }, {}); assert.equal(r.statusCode, 404);
r = await R("PUT", "/:groupId/automod/rules/:type", B, { type: "spam" }, { count: 1 }); assert.equal(r.statusCode, 400);
r = await R("PUT", "/:groupId/automod/rules/:type", A, { type: "spam" }, { count: 4 }); assert.equal(r.statusCode, 403);
r = await R("PUT", "/:groupId/automod/rules/:type", B, { type: "spam" }, { enabled: true, count: 4, windowSec: 8 }); assert.equal(r.statusCode, 200); assert.equal(r.body.rule.count, 4);
r = await R("DELETE", "/:groupId/automod/rules/:type", B, { type: "spam" }); assert.equal(r.statusCode, 200);
// aprovar / recusar pelas rotas
await setAutomodRule(db, U.Olga.id, g.id, "new-users", { hours: 24 }, Date.now());
await db.update((d) => { d.groups.find((x) => x.id === g.id).automod.held = []; });
await post(D, "pela rota 1", Date.now()); await post(D, "pela rota 2", Date.now() + 1);
const [h1, h2] = group().automod.held.map((h) => h.id); assert.ok(h1 && h2);
r = await R("POST", "/:groupId/automod/held/:heldId/approve", A, { heldId: h1 }); assert.equal(r.statusCode, 403);
r = await R("POST", "/:groupId/automod/held/:heldId/approve", B, { heldId: h1 }); assert.equal(r.statusCode, 200); assert.equal(r.body.published, true);
r = await R("POST", "/:groupId/automod/held/:heldId/reject", B, { heldId: h2 }); assert.equal(r.statusCode, 200); assert.equal(r.body.published, false);
r = await R("POST", "/:groupId/automod/held/:heldId/reject", B, { heldId: h2 }); assert.equal(r.statusCode, 404);
const texts = (await readMessages(db, getMessageStore(), U.Dora.id, ch, { limit: 100 })).value.messages.map((m) => m.body);
assert.ok(texts.includes("pela rota 1") && !texts.includes("pela rota 2"));
console.log("routes25 ok");
