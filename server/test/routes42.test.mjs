// Status personalizado: validação, prazo, quem vê (amigos e tripulação), invisível esconde, e as peças da tela.
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { friendsRouter } from "../.test-build/routes/friends.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { listMembers } from "../.test-build/groups/members.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { isSingleEmoji, parseCustomStatus, customStatusOf, setCustomStatus, CUSTOM_STATUS_LIMITS } from "../.test-build/friends/customStatus.js";
import { buildFriendsOverview } from "../.test-build/friends/view.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e42-"));
const db = await initDatabase(dir);
setMessageStore(await openFileMessageStore(dir));
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [ana, bia, caio] = [await mk("Ana"), await mk("Bia"), await mk("Caio")];
const acct = (u, n) => ({ kind: "user", subjectId: u.id, displayName: n });
const [A, B, C] = [acct(ana, "Ana"), acct(bia, "Bia"), acct(caio, "Caio")];

async function call(router, m, p, req) {
  const route = router.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p}`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const F = (m, p, auth, extra = {}) => call(friendsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra });
const put = (auth, body) => F("PUT", "/custom-status", auth, { body });
const overview = (who) => buildFriendsOverview(db, who.subjectId, [], () => true);

// ---- emoji
for (const ok of ["🎮", "🔥", "👨‍👩‍👧", "🇧🇷", "❤️"]) assert.equal(isSingleEmoji(ok), true, `emoji ${ok}`);
for (const bad of ["", "a", "1", "ab", "🎮🎮", "🎮x", "<b>", "::"]) assert.equal(isSingleEmoji(bad), false, `não é emoji: ${bad}`);

// ---- validação pura
assert.deepEqual(parseCustomStatus({ text: "  Jogando   Valorant \n", emoji: "🎮" }), { ok: true, value: { text: "Jogando Valorant", emoji: "🎮", minutes: null } });
assert.deepEqual(parseCustomStatus({ text: "", emoji: "" }), { ok: true, value: null }, "vazio apaga");
assert.deepEqual(parseCustomStatus({ text: null }), { ok: true, value: null });
assert.deepEqual(parseCustomStatus({}), { ok: true, value: null });
assert.deepEqual(parseCustomStatus({ emoji: "🎮" }), { ok: true, value: { text: "", emoji: "🎮", minutes: null } }, "só emoji vale");
assert.equal(parseCustomStatus({ text: "x".repeat(CUSTOM_STATUS_LIMITS.text + 1) }).ok, false);
assert.equal(parseCustomStatus({ text: "x".repeat(CUSTOM_STATUS_LIMITS.text) }).ok, true);
for (const bad of [{ text: 5 }, { text: {} }, { emoji: 7 }, { emoji: "abc" }, { text: "a", minutes: 0 }, { text: "a", minutes: 10081 }, { text: "a", minutes: 1.5 }, { text: "a", minutes: "5" }]) {
  assert.equal(parseCustomStatus(bad).ok, false, JSON.stringify(bad));
}
assert.equal(parseCustomStatus({ text: "a\u0000b\u0007c" }).value.text, "a b c", "controles viram espaço");
assert.equal(parseCustomStatus({ text: "<script>alert(1)</script>" }).value.text, "<script>alert(1)</script>", "é só texto: o app nunca renderiza HTML");

// ---- rota
let r = await put(A, { text: "Jogando Valorant", emoji: "🎮", minutes: 60 });
assert.equal(r.statusCode, 200); assert.deepEqual(r.body.customStatus, { text: "Jogando Valorant", emoji: "🎮" }); assert.ok(r.body.customStatusUntil > Date.now());
assert.equal((await put(A, { text: "x".repeat(61) })).statusCode, 400);
assert.equal((await put(A, { emoji: "abc" })).statusCode, 400);
assert.deepEqual(customStatusOf(db, ana.id), { text: "Jogando Valorant", emoji: "🎮" }, "pedido inválido não estraga o que já valia");

// ---- quem vê: amigos e tripulação
await db.update((d) => { d.friendships.push({ a: ana.id, b: bia.id, status: "accepted", createdAt: 1, acceptedAt: 2, requesterId: ana.id }); });
const friendOf = (who, id) => overview(who).friends.find((f) => f.id === id);
assert.deepEqual(friendOf(B, ana.id).customStatus, { text: "Jogando Valorant", emoji: "🎮" }, "a amiga vê");
assert.deepEqual(overview(A).customStatus, { text: "Jogando Valorant", emoji: "🎮" }, "eu vejo o meu");
assert.ok(typeof overview(A).customStatusUntil === "number");
assert.equal(overview(B).customStatus, null);
// invisível: esconde de todos, menos de mim
await db.update((d) => { d.users.find((u) => u.id === ana.id).presence = "invisible"; });
assert.equal(friendOf(B, ana.id).customStatus, null, "invisível esconde o status");
assert.deepEqual(overview(A).customStatus, { text: "Jogando Valorant", emoji: "🎮" }, "mas eu ainda vejo o meu");
await db.update((d) => { delete d.users.find((u) => u.id === ana.id).presence; });

// tripulação
const g = await createGroup(db, ana.id, "Nave");
const gid = g.value.id;
await db.update((d) => { const gr = d.groups.find((x) => x.id === gid); for (const u of [bia, caio]) gr.memberIds.push(u.id); });
const members = (who) => listMembers(db, who.subjectId, gid, { rooms: [], isOnline: () => true }).value;
assert.deepEqual(members(B).find((m) => m.id === ana.id).customStatus, { text: "Jogando Valorant", emoji: "🎮" }, "a tripulação vê");
assert.deepEqual(members(C).find((m) => m.id === ana.id).customStatus, { text: "Jogando Valorant", emoji: "🎮" }, "mesmo quem não é amigo");
assert.equal(members(C).find((m) => m.id === bia.id).customStatus, null);
await db.update((d) => { d.users.find((u) => u.id === ana.id).presence = "invisible"; });
assert.equal(members(B).find((m) => m.id === ana.id).customStatus, null, "invisível esconde na tripulação");
assert.deepEqual(members(A).find((m) => m.id === ana.id).customStatus, { text: "Jogando Valorant", emoji: "🎮" });
await db.update((d) => { delete d.users.find((u) => u.id === ana.id).presence; });

// ---- prazo: vencido some sem gravar nada
const t0 = Date.now();
await setCustomStatus(db, bia.id, { text: "Almoço", emoji: "🍝", minutes: 30 }, t0);
assert.deepEqual(customStatusOf(db, bia.id, t0 + 29 * 60_000), { text: "Almoço", emoji: "🍝" });
assert.equal(customStatusOf(db, bia.id, t0 + 30 * 60_000), null, "venceu");
assert.equal(customStatusOf(db, bia.id, t0 + 31 * 60_000), null);
// sem prazo vale até apagar
await setCustomStatus(db, caio.id, { text: "Estudando", emoji: null, minutes: null }, t0);
assert.deepEqual(customStatusOf(db, caio.id, t0 + 10 * 24 * 3600_000), { text: "Estudando", emoji: null });
assert.equal(db.get().users.find((u) => u.id === caio.id).customStatus.until, undefined);
// apagar
r = await put(C, { text: "" });
assert.equal(r.statusCode, 200); assert.equal(r.body.customStatus, null);
assert.equal(db.get().users.find((u) => u.id === caio.id).customStatus, undefined, "apagar remove o campo");

// ---- limite de pedidos
let limited = 0;
for (let i = 0; i < 25; i++) if ((await put(B, { text: `s${i}` })).statusCode === 429) limited++;
assert.ok(limited >= 1, "muitas mudanças seguidas são limitadas");

// ---- peças da tela
const clientSrc = new URL("../../client/src/", import.meta.url);
const src = (f) => readFile(new URL(f, clientSrc), "utf8");
const api = await src("lib/api.ts");
assert.ok(api.includes("setCustomStatus") && api.includes("customStatus"), "api do client");
const picker = await src("components/status/StatusPicker.tsx");
assert.ok(picker.includes("custom-status-text"), "campo do status personalizado no seletor");
const members2 = await src("components/members/MemberSidebar.tsx");
assert.ok(members2.includes("customStatus"), "a lista lateral mostra o status personalizado");

console.log("routes42 ok");
