// Caixa de menções (search/mentions.ts + GET /api/mentions): só o que cita a pessoa de verdade, só onde ela lê.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage } from "../.test-build/chat/chat.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { mentionNeedles, recentMentions, MENTION_LIMITS } from "../.test-build/search/mentions.js";
import { mentionsRouter } from "../.test-build/routes/mentions.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e80-"));
const db = await initDatabase(dir);
const store = await openFileMessageStore(dir); setMessageStore(store);
for (const n of ["Olga", "Ana", "Bia", "Caio", "Fora"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const act = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const g1 = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g1.channels[0].id;
const g2 = (await createGroup(db, U.Fora.id, "Outra")).value; const ch2 = g2.channels[0].id;
await db.update((d) => {
  const a = d.groups.find((q) => q.id === g1.id);
  for (const u of [U.Ana, U.Bia, U.Caio]) a.memberIds.push(u.id);
  a.nicknames = { [U.Ana.id]: "Aninha" };
  a.roles = [{ id: "rol1", name: "Pilotos", color: null, icon: null, hoist: false, mentionable: true, permissions: [], createdAt: 1 }];
  a.roleAssignments = { [U.Ana.id]: ["rol1"] };
  d.groups.find((q) => q.id === g2.id).memberIds.push(U.Ana.id);
});
let t = 1000;
const say = async (u, body, channel = ch) => { const r = await postMessage(db, store, act(u), channel, body, undefined, undefined, t++); assert.ok(r.ok, JSON.stringify(r)); return r.value.message; };

// ---- agulhas: nome na constelação, nome da conta, @todos e cargos que eu tenho (sem acento, minúsculas)
assert.deepEqual(mentionNeedles(db, U.Ana.id).sort(), ["@ana", "@aninha", "@pilotos", "@todos"].sort());
assert.deepEqual(mentionNeedles(db, U.Bia.id).sort(), ["@bia", "@todos"], "sem cargo, sem apelido");
assert.deepEqual(mentionNeedles(db, "ninguem"), ["@todos"], "conta inexistente: só o coletivo");

// ---- mensagens
await say(U.Olga, "oi @Aninha, tudo bem?");        // por apelido
await say(U.Bia, "@Ana vamos jogar?");              // pelo nome da conta (não vale: ela tem apelido aqui)
await say(U.Caio, "fala @pilotos, reunião agora");   // pelo cargo
await say(U.Olga, "@todos atenção ao aviso");        // coletivo (Olga é dona e pode)
await say(U.Bia, "@todos hoje à noite");             // Bia não pode @todos: não conta como menção
await say(U.Caio, "@Maraca nada a ver com ninguém"); // ninguém
await say(U.Ana, "eu me chamo @Aninha mesmo");       // a própria pessoa
await say(U.Olga, "e-mail ana@aninha.com não é menção"); // sem espaço antes do @
await say(U.Fora, "@Ana lá da outra", ch2);          // outra constelação: Ana é membro e lê

let hits = await recentMentions(db, store, U.Ana.id);
const bodies = hits.map((h) => h.snippet);
assert.ok(bodies.some((b) => b.includes("oi @Aninha")), "pelo apelido: " + JSON.stringify(bodies));
assert.ok(bodies.some((b) => b.includes("@pilotos")), "pelo cargo");
assert.ok(bodies.some((b) => b.includes("@todos atenção")), "@todos de quem pode");
assert.ok(bodies.some((b) => b.includes("lá da outra")), "de outra constelação em que ela está");
assert.equal(bodies.some((b) => b.includes("hoje à noite")), false, "@todos de quem não pode não vale");
assert.equal(bodies.some((b) => b.includes("Maraca")), false);
assert.equal(bodies.some((b) => b.includes("eu me chamo")), false, "nunca a própria mensagem");
assert.equal(bodies.some((b) => b.includes("ana@aninha")), false, "e-mail não é menção");
assert.equal(bodies.some((b) => b.includes("vamos jogar")), false, "dentro desta constelação ela é Aninha: @Ana não a cita");
// ordem: da mais nova para a mais antiga
const times = hits.map((h) => h.createdAt);
assert.deepEqual([...times].sort((a, b) => b - a), times);
// formato do resultado
const first = hits.find((h) => h.snippet.includes("@todos atenção"));
assert.equal(first.channelName, g1.channels[0].name); assert.equal(first.groupName, "Nave"); assert.equal(first.authorName, "Olga"); assert.equal(first.direct, false); assert.equal(first.groupId, g1.id);

// Bia vê só as dela
hits = await recentMentions(db, store, U.Bia.id);
assert.deepEqual(hits.map((h) => h.snippet).sort(), ["@todos atenção ao aviso"], "Bia só foi citada pelo @todos da dona");
// quem não está em nada
assert.deepEqual(await recentMentions(db, store, U.Caio.id), (await recentMentions(db, store, U.Caio.id)), "estável");
// Caio: citado por ninguém além do @todos
assert.deepEqual((await recentMentions(db, store, U.Caio.id)).map((h) => h.snippet), ["@todos atenção ao aviso"]);
// Fora não lê a constelação 1 e só foi citada por ninguém
assert.deepEqual(await recentMentions(db, store, U.Fora.id), [], "não lê o canal da Nave e ninguém a citou na dela");
// usuário que saiu da constelação não lê mais
await db.update((d) => { const a = d.groups.find((q) => q.id === g1.id); a.memberIds = a.memberIds.filter((id) => id !== U.Ana.id); });
hits = await recentMentions(db, store, U.Ana.id);
assert.deepEqual(hits.map((h) => h.snippet), ["@Ana lá da outra"], "saiu da Nave: só sobra a outra");
await db.update((d) => { d.groups.find((q) => q.id === g1.id).memberIds.push(U.Ana.id); });

// limite
for (let i = 0; i < MENTION_LIMITS.results + 5; i++) await say(U.Olga, `@Aninha número ${i}`);
hits = await recentMentions(db, store, U.Ana.id);
assert.equal(hits.length, MENTION_LIMITS.results, "no máximo " + MENTION_LIMITS.results);
assert.ok(hits[0].snippet.includes("número"), "as mais novas primeiro");

// ---- rota
async function call(auth) {
  const route = mentionsRouter.routes.find((q) => q.method === "GET" && q.path === "/"); assert.ok(route, "rota GET /");
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res);
  const req = { params: {}, query: {}, headers: {}, auth };
  return new Promise((resolve, reject) => { res.json = (v) => ((res.body = v), resolve(res), res); Promise.resolve(route.handlers.at(-1)(req, res, (er) => (er ? reject(er) : resolve(res)))).catch(reject); });
}
let r = await call(act(U.Bia));
assert.equal(r.statusCode, 200);
assert.deepEqual(r.body.mentions.map((m) => m.snippet), ["@todos atenção ao aviso"]);
for (let i = 0; i < 19; i++) await call(act(U.Bia));
r = await call(act(U.Bia));
assert.equal(r.statusCode, 429, "20 por minuto");
r = await call(act(U.Caio));
assert.equal(r.statusCode, 200, "o limite é por pessoa");
console.log("routes80 ok");
