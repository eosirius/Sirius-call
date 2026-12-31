import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { invitesRouter } from "../.test-build/routes/invites.js";
import { searchRouter } from "../.test-build/routes/search.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, postSticker } from "../.test-build/chat/chat.js";
import { sendRequest, acceptRequest, blockUser } from "../.test-build/friends/friends.js";
import { dmChannelId } from "../.test-build/friends/dm.js";
import { searchAll } from "../.test-build/search/search.js";
import { foldText, parseQuery, snippetAround, escapeLike } from "../.test-build/search/fold.js";

// ---------- texto ----------
assert.equal(foldText("AÇÃO Crème Ñandú"), "acao creme nandu");
assert.equal(parseQuery(" a "), null); assert.equal(parseQuery(5), null); assert.equal(parseQuery(undefined), null);
assert.equal(parseQuery("  oi   mundo  "), "oi mundo"); assert.equal(parseQuery("x".repeat(100)).length, 64);
assert.equal(escapeLike("50%_a\\"), "50\\%\\_a\\\\");
assert.equal(snippetAround("um texto curto", "curto"), "um texto curto");
const long = "a".repeat(200) + " ALVO " + "b".repeat(200);
const sn = snippetAround(long, "alvo"); assert.ok(sn.startsWith("…") && sn.endsWith("…") && sn.includes("ALVO") && sn.length < 200, sn.length);

const dir = await mkdtemp(path.join(os.tmpdir(), "e22-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, a, b, x] = [await mk("Olga"), await mk("Ana"), await mk("Beto"), await mk("Xavier")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, A, B, X] = [acct(o, "Olga"), acct(a, "Ana"), acct(b, "Beto"), acct(x, "Xavier")];
const GID = "gst_" + "cd".repeat(8);
const GUEST = { kind: "guest", subjectId: GID, displayName: "Visitante" };
await db.update((d) => d.sessions.push({ tokenHash: "h", kind: "guest", subjectId: GID, displayName: "Visitante", createdAt: Date.now(), expiresAt: Date.now() + 1e9 }));

async function call(router, m, p, req, skip = false) {
  let route = router.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p} existe`);
  if (skip) route = { ...route, handlers: route.handlers.slice(1) };
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (v) => ((res.body = v), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const G = (m, p, auth, extra = {}) => call(groupsRouter, m, p, { auth, body: {}, params: {}, query: {}, header: () => "", ...extra });
const S = (auth, q, extra = {}) => call(searchRouter, "GET", "/", { auth, query: q === undefined ? {} : { q, ...extra }, header: () => "" });
const say = async (who, ch, text) => (await postMessage(db, ms, who, ch, text)).value.message;

// Duas constelações: "Nave" (Olga, Ana, Beto, convidado) e "Base" (Olga, Xavier).
let r = await G("POST", "/", O, { body: { name: "Nave" } }); const gN = r.body.group.id; const chN = r.body.group.channels[0].id;
r = await G("POST", "/:groupId/channels", O, { params: { groupId: gN }, body: { name: "Café da Manhã" } });
const chCafe = r.body.channel.id;
r = await G("POST", "/", O, { body: { name: "Base" } }); const gB = r.body.group.id; const chB = r.body.group.channels[0].id;
const join = async (gid, who) => { const inv = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} }); const j = await call(invitesRouter, "POST", "/join", { auth: who, body: { code: inv.body.invite.code }, params: {} }, true); assert.equal(j.statusCode, 200); };
for (const who of [A, B, GUEST]) await join(gN, who);
await join(gB, X);

await say(A, chN, "Vamos jogar AÇÃO hoje à noite?");
await say(B, chN, "Pode ser, eu levo o pão de queijo");
await say(O, chCafe, "bom dia! Quem quer café com pão?");
await say(O, chB, "segredo da Base: açao secreta");
await say(X, chB, "100% certeza que é_isso");
await postSticker(db, ms, O, chN, "s:joinha").catch(() => {});

// ---------- validação ----------
r = await S(A); assert.deepEqual(r.body, { query: "", messages: [], people: [], channels: [], roles: [], threads: [] });
r = await S(A, "a"); assert.equal(r.body.messages.length, 0, "1 letra não busca");
r = await S(A, ["ação", "x"]); assert.equal(r.statusCode, 200); assert.equal(r.body.messages.length, 0, "q repetido (array) não vale");
r = await S(A, { toString: () => "ação" }); assert.equal(r.body.messages.length, 0, "objeto não vale");

// ---------- mensagens: sem acento e sem maiúscula, só onde pode ler ----------
r = await S(A, "acao"); assert.equal(r.statusCode, 200);
assert.deepEqual(r.body.messages.map((m) => m.body ?? m.snippet), ["Vamos jogar AÇÃO hoje à noite?"], "Ana vê só a da Nave (a da Base é de outra constelação)");
const hit = r.body.messages[0];
assert.equal(hit.channelId, chN); assert.equal(hit.groupId, gN); assert.equal(hit.groupName, "Nave"); assert.equal(hit.authorName, "Ana"); assert.equal(hit.direct, false);
assert.ok(!("body" in hit), "só o trecho, não a mensagem inteira");
r = await S(O, "ACAO"); assert.equal(r.body.messages.length, 2, "Olga está nas duas constelações");
assert.deepEqual(r.body.messages.map((m) => m.groupName), ["Base", "Nave"], "mais nova primeiro");
r = await S(O, "acao", { groupId: gN }); assert.equal(r.body.messages.length, 1, "groupId limita a uma constelação");
r = await S(O, "acao", { groupId: "grp_inexistente" }); assert.deepEqual([r.body.messages.length, r.body.channels.length, r.body.people.length], [0, 0, 0]);
r = await S(X, "acao"); assert.deepEqual(r.body.messages.map((m) => m.groupName), ["Base"], "Xavier só vê a Base");
r = await S(X, "pão"); assert.equal(r.body.messages.length, 0, "não vaza mensagens de constelação alheia");
r = await S(A, "pao de queijo"); assert.equal(r.body.messages.length, 1);
r = await S(GUEST, "pao"); assert.equal(r.statusCode, 200); assert.equal(r.body.messages.length, 2, "convidado lê o que a constelação dele tem");
// LIKE: % e _ valem como texto, não como curinga
r = await S(X, "100%"); assert.equal(r.body.messages.length, 1);
r = await S(X, "é_isso"); assert.equal(r.body.messages.length, 1);
r = await S(X, "100_"); assert.equal(r.body.messages.length, 0, "_ não é curinga");
r = await S(X, "%%"); assert.equal(r.body.messages.length, 0, "%% não casa tudo");
// mensagem apagada some da busca
const doomed = await say(A, chN, "mensagem-descartavel-zzz");
r = await S(A, "descartavel-zzz"); assert.equal(r.body.messages.length, 1);
await ms.remove(chN, doomed.id);
r = await S(A, "descartavel-zzz"); assert.equal(r.body.messages.length, 0);
// mensagem editada: vale o texto novo
const ed = await say(A, chN, "texto-antigo-qqq"); await ms.patch(chN, ed.id, { body: "texto-novo-www", editedAt: Date.now() });
assert.equal((await S(A, "antigo-qqq")).body.messages.length, 0); assert.equal((await S(A, "novo-www")).body.messages.length, 1);
// limite de resultados
for (let i = 0; i < 30; i++) await say(A, chN, `rodada-lim ${i}`);
r = await S(A, "rodada-lim"); assert.equal(r.body.messages.length, 20, "no máximo 20 mensagens");
assert.ok(r.body.messages[0].createdAt >= r.body.messages[19].createdAt);

// ---------- canais ----------
r = await S(A, "cafe da"); assert.deepEqual(r.body.channels.map((c) => [c.name, c.groupName]), [["Café da Manhã", "Nave"]]);
r = await S(X, "cafe"); assert.equal(r.body.channels.length, 0, "canal de constelação alheia não aparece");
r = await S(A, "geral"); assert.equal(r.body.channels.length, 1, "o canal 'geral' de cada constelação, mas só a que Ana participa");

// ---------- cargos ----------
r = await G("POST", "/:groupId/roles", O, { params: { groupId: gN }, body: { name: "Capitães", color: "amber", icon: "👑" } }); assert.equal(r.statusCode, 201);
r = await S(A, "capitaes"); assert.deepEqual(r.body.roles.map((x) => [x.name, x.icon, x.color, x.groupName]), [["Capitães", "👑", "amber", "Nave"]]);
r = await S(X, "capitaes"); assert.equal(r.body.roles.length, 0, "cargos de outra constelação não aparecem");

// ---------- pessoas ----------
r = await S(A, "bet"); assert.deepEqual(r.body.people.map((p) => [p.name, p.groupName, p.friend]), [["Beto", "Nave", false]]);
r = await S(A, "ana"); assert.equal(r.body.people.length, 0, "a própria pessoa não aparece");
r = await S(A, "xavier"); assert.equal(r.body.people.length, 0, "quem não divide constelação nem é amigo não aparece");
r = await S(A, "visit"); assert.equal(r.body.people.length, 1, "convidados da constelação aparecem"); assert.equal(r.body.people[0].id, GID);
r = await S(O, "xav"); assert.equal(r.body.people.length, 1);
// apelido: vale o apelido na constelação (e o nome da conta também acha)
r = await G("PUT", "/:groupId/nickname", B, { params: { groupId: gN }, body: { nickname: "Cometa" } });
assert.equal(r.statusCode, 200, "apelido salvo");
if (r.statusCode === 200) {
  r = await S(A, "comet"); assert.deepEqual(r.body.people.map((p) => p.name), ["Cometa"]);
  r = await S(A, "beto"); assert.deepEqual(r.body.people.map((p) => p.name), ["Cometa"], "o nome da conta também acha, mostrando o apelido");
}
// amigo que não divide constelação
await sendRequest(db, X.subjectId, a.id, Date.now()); await acceptRequest(db, a.id, x.id);
r = await S(A, "xavier"); assert.deepEqual(r.body.people.map((p) => [p.name, p.friend, p.groupName]), [["Xavier", true, null]], "amigo aparece mesmo sem constelação em comum");
r = await S(A, "xavier", { groupId: gN }); assert.equal(r.body.people.length, 0, "com groupId só quem é da constelação");

// ---------- conversas diretas ----------
const dm = dmChannelId(a.id, x.id);
await say(A, dm, "Psiu, segredinho do cafezinho");
r = await S(A, "segredinho"); assert.deepEqual(r.body.messages.map((m) => [m.direct, m.channelName]), [[true, "Xavier"]], "a DM aparece com o nome da outra pessoa");
r = await S(X, "segredinho"); assert.deepEqual(r.body.messages.map((m) => [m.direct, m.channelName]), [[true, "Ana"]]);
r = await S(O, "segredinho"); assert.equal(r.body.messages.length, 0, "terceiros não leem DM");
r = await S(B, "segredinho"); assert.equal(r.body.messages.length, 0);
r = await S(GUEST, "segredinho"); assert.equal(r.body.messages.length, 0);
r = await S(A, "segredinho", { groupId: gN }); assert.equal(r.body.messages.length, 0, "com groupId não entra DM");
// bloqueio esconde a conversa de quem bloqueou e de quem foi bloqueado
await blockUser(db, a.id, x.id);
r = await S(A, "segredinho"); assert.equal(r.body.messages.length, 0, "bloqueou: a DM some");
r = await S(X, "segredinho"); assert.equal(r.body.messages.length, 0, "foi bloqueado: também some");
r = await S(A, "xavier"); assert.equal(r.body.people.length, 0, "bloqueado não aparece como amigo");

// ---------- saiu da constelação: perde a busca nela ----------
r = await G("POST", "/:groupId/leave", B, { params: { groupId: gN } }); assert.equal(r.statusCode, 200);
r = await S(B, "acao"); assert.equal(r.body.messages.length, 0, "quem saiu não busca mais lá");
r = await S(B, "cafe da"); assert.equal(r.body.channels.length, 0);

// ---------- limite de pedidos ----------
let last; for (let i = 0; i < 45; i++) last = await S(O, "limite-zzz");
assert.equal(last.statusCode, 429, "40 buscas por minuto");
console.log("routes22 ok");
