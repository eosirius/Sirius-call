// Filtro tem: da busca (tem:link, tem:codigo, tem:fixada) em search/fold.ts e search/search.ts.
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
import { accessFor, pinMessage, postMessage, typingTargets } from "../.test-build/chat/chat.js";
import { searchAll } from "../.test-build/search/search.js";
import { parseSearch, matchesHas } from "../.test-build/search/fold.js";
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

// ---------- parseSearch
{
  const has = (t) => parseSearch(t).filters.has;
  assert.deepEqual(has("oi mundo"), []);
  assert.deepEqual(has("tem:link"), ["link"]); assert.equal(parseSearch("tem:link").text, "", "só filtro");
  assert.deepEqual(has("reunião tem:LINK"), ["link"], "caixa");
  assert.deepEqual(has("has:code"), ["code"]); assert.deepEqual(has("tem:código"), ["code"], "acento");
  assert.deepEqual(has("tem:codigo tem:fixada"), ["code", "pinned"], "juntos");
  assert.deepEqual(has("tem:fixado"), ["pinned"]); assert.deepEqual(has("has:pinned"), ["pinned"]);
  assert.deepEqual(has("tem:link tem:url"), ["link"], "repetido não duplica");
  const bad = parseSearch("tem:foto oi");
  assert.equal(bad.filtered, false, "valor desconhecido não vira filtro"); assert.equal(bad.text, "tem:foto oi", "e não some");
  assert.equal(parseSearch("tem:").filtered, false);
  assert.equal(parseSearch("sistem:link oi").filtered, false, "tem que começar a palavra");
  assert.equal(parseSearch("de:ana tem:link oi").filters.from, "ana");
  assert.equal(parseSearch('tem:"link"').filters.has[0], "link", "aspas");
}

// ---------- matchesHas (puro)
assert.equal(matchesHas([], "qualquer", false), true);
assert.equal(matchesHas(["link"], "veja https://exemplo.com/a", false), true);
assert.equal(matchesHas(["link"], "veja HTTP://exemplo.com", false), true, "caixa");
assert.equal(matchesHas(["link"], "http sem nada", false), false);
assert.equal(matchesHas(["link"], "ftp://x", false), false, "só http e https");
assert.equal(matchesHas(["code"], "use `npm i`", false), true); assert.equal(matchesHas(["code"], "```\nx\n```", false), true);
assert.equal(matchesHas(["code"], "sem", false), false);
assert.equal(matchesHas(["pinned"], "x", true), true); assert.equal(matchesHas(["pinned"], "x", false), false);
assert.equal(matchesHas(["link", "pinned"], "https://a.b", false), false, "precisa de TUDO");
assert.equal(matchesHas(["link", "pinned"], "https://a.b", true), true);

// ---------- searchAll
const room = group().channels[0].id;
const text = (await create(O, { name: "Papo", type: "text" })).body.channel.id;
const say = async (who, ch, body, iso) => { const r = await postMessage(db, store, who, ch, body, undefined, undefined, Date.parse(iso)); assert.equal(r.ok, true, body); return r.value?.message?.id ?? r.message?.id ?? r.data?.message?.id; };
const a = await say(M1, room, "receita no https://receita.exemplo/bolo de cenoura", "2026-12-20T15:00:00Z");
const b = await say(M2, room, "receita de bolo sem link", "2026-12-21T15:00:00Z");
const c = await say(M1, text, "receita `bolo.sh` pronta", "2026-12-22T15:00:00Z");
const d = await say(M2, text, "bolo https://outro.exemplo e `x`", "2026-12-23T15:00:00Z");
const ids = (res) => res.messages.map((m) => m.snippet).sort();
let res = await searchAll(db, store, o.id, "bolo");
assert.equal(res.messages.length, 4); assert.equal(res.filters, undefined);
res = await searchAll(db, store, o.id, "bolo tem:link");
assert.equal(res.messages.length, 2, "só com link"); assert.ok(res.messages.every((m) => /https:\/\//.test(m.snippet) || m.snippet.includes("exemplo")));
assert.deepEqual(res.filters.has, ["link"]);
res = await searchAll(db, store, o.id, "tem:link");
assert.equal(res.messages.length, 2, "texto vazio vale só com filtro");
res = await searchAll(db, store, o.id, "bolo tem:codigo");
assert.equal(res.messages.length, 2, "código: c e d");
res = await searchAll(db, store, o.id, "bolo tem:link tem:codigo");
assert.equal(res.messages.length, 1, "os dois: só o d"); assert.ok(res.messages[0].snippet.includes("outro.exemplo"));
res = await searchAll(db, store, o.id, "bolo tem:link de:mara"); assert.equal(res.messages.length, 1, "combina com de:");
res = await searchAll(db, store, o.id, "bolo tem:link em:papo"); assert.equal(res.messages.length, 1, "combina com em:");
res = await searchAll(db, store, o.id, "bolo tem:fixada"); assert.equal(res.messages.length, 0, "nada fixado ainda");
// fixar uma mensagem (precisa do canal de texto: o Comandante fixa)
const pinned = await pinMessage(db, store, o.id, text, (await store.search([text], "outro", 5))[0].id, true);
assert.equal(pinned.ok, true);
res = await searchAll(db, store, o.id, "bolo tem:fixada");
assert.equal(res.messages.length, 1); assert.ok(res.messages[0].snippet.includes("outro.exemplo"));
res = await searchAll(db, store, o.id, "tem:fixada tem:link"); assert.equal(res.messages.length, 1);
res = await searchAll(db, store, o.id, "tem:fixada tem:codigo"); assert.equal(res.messages.length, 1, "o fixado também tem código");
res = await searchAll(db, store, o.id, "receita tem:fixada"); assert.equal(res.messages.length, 0, "a fixada não casa o texto");
// quem não é da constelação não acha nada, mesmo com filtro
assert.equal((await searchAll(db, store, "u-ninguem", "bolo tem:link")).messages.length, 0);
// o filtro não mexe nas outras buscas
assert.equal((await searchAll(db, store, o.id, "papo")).channels.length, 1);

// ---------- tela
const palette = await readFile(new URL("../../client/src/components/shell/CommandPalette.tsx", import.meta.url), "utf8");
assert.ok(palette.includes("tem:link"), "a dica da busca lembra do filtro");
console.log("routes60 ok");
