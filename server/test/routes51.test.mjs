// "Sobre mim" (profile/bio.ts + /api/profile/bio + MemberView.bio).
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { profileRouter } from "../.test-build/routes/profile.js";
import { parseBio, BIO_MAX } from "../.test-build/profile/bio.js";
import { buildAccountExport } from "../.test-build/auth/accountExport.js";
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


const P2 = (m, p, auth, body = {}) => call(profileRouter, m, p, { auth, body, params: {}, query: {}, headers: {}, ip: "1.1.1.1" });
const members = async (auth) => (await G("GET", "/:groupId/members", auth, { params: { groupId: gid } })).body.members;

// ---- parseBio (puro)
assert.deepEqual(parseBio("  oi  "), { ok: true, bio: "oi" });
assert.deepEqual(parseBio("   "), { ok: true, bio: null });
assert.deepEqual(parseBio(null), { ok: true, bio: null });
assert.equal(parseBio(7).ok, false);
assert.equal(parseBio("a".repeat(BIO_MAX + 1)).ok, false);
assert.equal(parseBio("a".repeat(BIO_MAX)).ok, true);
assert.equal(parseBio("😀".repeat(BIO_MAX)).ok, true, "conta caracteres");
assert.equal(parseBio("a\u0000b\u0007c").bio, "abc");
assert.equal(parseBio("l1\r\nl2\n\n\n\n\nl3").bio, "l1\nl2\n\nl3", "quebras: CRLF vira LF e 3+ seguidas viram uma linha em branco");
assert.equal(BIO_MAX, 190);

// ---- rotas
r = await P2("GET", "/bio", M1); assert.equal(r.statusCode, 200); assert.deepEqual(r.body, { bio: null, max: 190 });
r = await P2("PUT", "/bio", M1, { bio: "  Jogo à noite 🌙  " }); assert.equal(r.statusCode, 200); assert.equal(r.body.bio, "Jogo à noite 🌙");
assert.equal((await P2("GET", "/bio", M1)).body.bio, "Jogo à noite 🌙");
assert.equal((await P2("GET", "/bio", M2)).body.bio, null, "cada conta tem a sua");
assert.equal((await P2("PUT", "/bio", M1, { bio: "x".repeat(191) })).statusCode, 400);
assert.equal((await P2("PUT", "/bio", M1, { bio: 5 })).statusCode, 400);
assert.equal((await P2("GET", "/bio", M1)).body.bio, "Jogo à noite 🌙", "erro não apaga o que estava salvo");
// convidado não tem "Sobre mim"
const guest = { kind: "guest", subjectId: "gst_aaaaaaaaaaaaaaaa", displayName: "Visita" };
assert.equal((await P2("PUT", "/bio", guest, { bio: "oi" })).statusCode, 403);
assert.equal((await P2("GET", "/bio", guest)).statusCode, 403);

// ---- aparece na lista de membros para quem está na constelação, null para quem não tem
let list = await members(O);
assert.equal(list.find((m) => m.id === m1.id).bio, "Jogo à noite 🌙");
assert.equal(list.find((m) => m.id === m2.id).bio, null);
list = await members(M2);
assert.equal(list.find((m) => m.id === m1.id).bio, "Jogo à noite 🌙", "Tripulante também vê");
// quem não é da constelação não lê a lista (e portanto não lê o texto)
const outsider = await mk("Fora");
const rOut = await G("GET", "/:groupId/members", { kind: "user", subjectId: outsider.id, displayName: "Fora" }, { params: { groupId: gid } });
assert.notEqual(rOut.statusCode, 200, "de fora não vê a lista");
assert.equal(JSON.stringify(rOut.body ?? {}).includes("Jogo à noite"), false);
// apagar
r = await P2("PUT", "/bio", M1, { bio: "   " }); assert.equal(r.body.bio, null);
assert.equal(db.get().users.find((u) => u.id === m1.id).bio, undefined, "campo some");
assert.equal((await members(O)).find((m) => m.id === m1.id).bio, null);

// ---- entra na exportação dos dados
await P2("PUT", "/bio", M2, { bio: "meu texto" });
const exp = buildAccountExport(db.get(), db.get().users.find((u) => u.id === m2.id), Date.now());
assert.equal(exp.profile.bio, "meu texto");

// ---- ligação de tela
{
  const { readFile } = await import("node:fs/promises");
  const src = (f) => readFile(new URL(f, new URL("../../client/src/", import.meta.url)), "utf8");
  assert.ok((await src("components/members/MemberHoverCard.tsx")).includes("Sobre mim"), "o cartão mostra o texto");
  assert.ok((await src("components/settings/ProfileTab.tsx")).includes("{isAccount && <BioSection />}"), "só contas editam");
}

// ---- ritmo: 20 trocas por minuto
let last; for (let i = 0; i < 25; i++) last = await P2("PUT", "/bio", M2, { bio: "t" + i });
assert.equal(last.statusCode, 429);
console.log("routes51 ok");
