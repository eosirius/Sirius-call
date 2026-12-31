// Filtros na busca: de:, em:, depois:, antes: (search/fold.ts parseSearch + search/search.ts).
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
import { parseSearch, brtDayStart } from "../.test-build/search/fold.js";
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


// ---------- parseSearch (puro)
{
  assert.equal(parseSearch(5), null);
  assert.equal(parseSearch("a"), null, "uma letra só: nada");
  assert.deepEqual(parseSearch("oi mundo"), { text: "oi mundo", filters: { from: null, channel: null, after: null, before: null, has: [] }, filtered: false });
  let p = parseSearch("bom dia de:Ana");
  assert.equal(p.text, "bom dia"); assert.equal(p.filters.from, "ana"); assert.equal(p.filtered, true);
  p = parseSearch('de:"Ana Maria" em:#Geral reunião');
  assert.equal(p.filters.from, "ana maria"); assert.equal(p.filters.channel, "geral"); assert.equal(p.text, "reunião");
  p = parseSearch("FROM:João in:Café");
  assert.equal(p.filters.from, "joao", "inglês, caixa e acento"); assert.equal(p.filters.channel, "cafe");
  p = parseSearch("de:x");
  assert.equal(p.text, "", "só filtro: texto vazio vale"); assert.equal(p.filtered, true);
  assert.equal(parseSearch("de:").text, "de:", "filtro sem valor fica como texto");
  assert.equal(parseSearch("nada de:").filtered, false);
  assert.equal(parseSearch("pode:comer").filtered, false, "chave desconhecida é texto");
  assert.equal(parseSearch("xde:ana oi").filtered, false, "tem que começar a palavra");
  // repetido vale o último
  assert.equal(parseSearch("de:ana de:bia").filters.from, "bia");
  // datas
  assert.equal(brtDayStart("2026-12-25"), Date.UTC(2026, 11, 25, 3));
  assert.equal(brtDayStart("2026-02-31"), null);
  assert.equal(brtDayStart("2026-13-01"), null);
  assert.equal(brtDayStart("25/12/2026"), null);
  p = parseSearch("depois:2026-12-20 antes:2026-12-25 oi");
  assert.equal(p.filters.after, Date.UTC(2026, 11, 21, 3), "depois = a partir do fim do dia");
  assert.equal(p.filters.before, Date.UTC(2026, 11, 25, 3), "antes = antes do começo do dia");
  p = parseSearch("depois:2026-02-31 oi");
  assert.equal(p.filtered, false, "data inválida não vira filtro"); assert.equal(p.text, "depois:2026-02-31 oi", "e não some");
  assert.equal(parseSearch("a".repeat(500)).text.length, 64);
}

// ---------- searchAll
const room = group().channels[0].id;
const other = (await create(O, { name: "Papo", type: "text" })).body.channel.id;
const at = (iso) => Date.parse(iso);
const say = async (who, ch, text, iso) => { const r = await postMessage(db, store, who, ch, text, undefined, undefined, at(iso)); assert.equal(r.ok, true, text); };
await say(M1, room, "festa de natal na casa", "2026-12-20T15:00:00Z");        // 20/12 12:00 BRT
await say(M2, room, "festa surpresa de natal", "2026-12-24T05:30:00Z");        // 24/12 02:30 BRT
await say(M1, other, "natal em familia", "2026-12-26T02:30:00Z");              // 25/12 23:30 BRT
await say(M2, other, "natal acabou", "2026-12-30T15:00:00Z");

const msgs = (r) => r.messages.map((m) => m.snippet);
let res = await searchAll(db, store, o.id, "natal");
assert.equal(res.messages.length, 4); assert.equal(res.filters, undefined, "sem filtro, sem eco");
res = await searchAll(db, store, o.id, "natal de:mara");
assert.deepEqual(msgs(res).sort(), ["festa de natal na casa", "natal em familia"].sort(), "de: Mara");
assert.deepEqual(res.filters.from, "mara");
assert.equal(res.people.length + res.channels.length + res.roles.length + res.threads.length, 0, "com filtro só vêm mensagens");
assert.equal((await searchAll(db, store, o.id, "natal de:MILO")).messages.length, 2, "caixa não importa");
assert.equal((await searchAll(db, store, o.id, "natal de:ninguem")).messages.length, 0);
// em: canal (nome do canal de voz padrão e o texto)
res = await searchAll(db, store, o.id, "natal em:papo");
assert.deepEqual(res.messages.map((m) => m.channelName), ["Papo", "Papo"]);
res = await searchAll(db, store, o.id, "natal em:#papo de:milo"); assert.deepEqual(msgs(res), ["natal acabou"], "filtros juntos");
// datas (dia em Brasília)
res = await searchAll(db, store, o.id, "natal depois:2026-12-24");
assert.deepEqual(msgs(res).sort(), ["natal acabou", "natal em familia"].sort(), "depois:24 = a partir do dia 25 (a de 23:30 do dia 25 BRT entra; a de 02:30 do dia 24 não)");
res = await searchAll(db, store, o.id, "natal antes:2026-12-24");
assert.deepEqual(msgs(res), ["festa de natal na casa"], "antes:24 = antes de 00:00 do dia 24");
res = await searchAll(db, store, o.id, "natal depois:2026-12-20 antes:2026-12-26");
assert.deepEqual(msgs(res).sort(), ["festa surpresa de natal", "natal em familia"].sort(), "intervalo");
// só filtro, sem texto: todas as mensagens da pessoa
res = await searchAll(db, store, o.id, "de:mara");
assert.equal(res.messages.length, 2, "só filtro");
res = await searchAll(db, store, o.id, "de:mara em:papo"); assert.deepEqual(msgs(res), ["natal em familia"]);
// novas primeiro
res = await searchAll(db, store, o.id, "de:milo");
assert.deepEqual(res.messages.map((m) => m.createdAt), [...res.messages.map((m) => m.createdAt)].sort((a, b) => b - a), "mais novas primeiro");
// de: vale para o apelido da constelação e para o nome da conta
await db.update((d) => { d.groups[0].nicknames = { ...(d.groups[0].nicknames ?? {}), [m1.id]: "Capitã" }; });
assert.equal((await searchAll(db, store, o.id, "de:capita")).messages.length, 2, "apelido, sem acento");
assert.equal((await searchAll(db, store, o.id, "de:mara")).messages.length, 2, "e o nome da conta");
// privacidade: quem não pode ler o canal não acha nada nele, nem com filtro
await patch(O, other, { private: true });
assert.equal((await searchAll(db, store, x.id, "natal em:papo")).messages.length, 0, "canal privado fica de fora");
assert.equal((await searchAll(db, store, x.id, "de:mara")).messages.length, 1, "só o que Xico pode ler");
// um filtro não abre a conversa direta de outros
assert.equal((await searchAll(db, store, x.id, "de:milo")).messages.length, 1);
// fronteira exata: uma mensagem às 00:00 de Brasília do dia 27
await say(M1, room, "borda exata", "2026-12-27T03:00:00Z");
assert.equal((await searchAll(db, store, o.id, "borda antes:2026-12-27")).messages.length, 0, "antes: não inclui o próprio começo do dia");
assert.equal((await searchAll(db, store, o.id, "borda antes:2026-12-28")).messages.length, 1);
assert.equal((await searchAll(db, store, o.id, "borda depois:2026-12-26")).messages.length, 1, "depois:26 já vale a partir de 00:00 do dia 27");
assert.equal((await searchAll(db, store, o.id, "borda depois:2026-12-27")).messages.length, 0);
// com filtro, nomes de pessoas não aparecem (só mensagens)
res = await searchAll(db, store, o.id, "mara de:milo"); assert.equal(res.people.length, 0);
assert.ok((await searchAll(db, store, o.id, "mara")).people.length > 0, "sem filtro a pessoa aparece");
// o limite de 20 respeita o filtro mesmo com muita mensagem
for (let i = 0; i < 30; i++) await say(M2, room, "spam " + i, "2026-12-30T16:00:00Z");
res = await searchAll(db, store, o.id, "spam de:milo"); assert.equal(res.messages.length, 20);
res = await searchAll(db, store, o.id, "de:mara spam"); assert.equal(res.messages.length, 0, "texto e filtro se somam");
// a rota passa o texto inteiro
{
  const { searchRouter } = await import("../.test-build/routes/search.js");
  const rr = await call(searchRouter, "GET", "/", { auth: O, query: { q: "natal de:mara" }, body: {}, params: {}, ip: "1.1.1.1" });
  assert.equal(rr.statusCode, 200); assert.equal(rr.body.messages.length, 2);
}
console.log("routes48 ok");
