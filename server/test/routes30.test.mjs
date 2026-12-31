import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { profileRouter } from "../.test-build/routes/profile.js";
import { getChatHub } from "../.test-build/chat/hub.js";
import { recordMessage, creditPresence, creditWatching, resetWatchMemory } from "../.test-build/profile/activity.js";
import { ACHIEVEMENTS } from "../.test-build/profile/achievements.js";
import { announceUnlocks } from "../.test-build/profile/unlocks.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e30-"));
const db = await initDatabase(dir);
const ana = await registerUser(db, "Ana", "senha-bem-longa-1");
const bia = await registerUser(db, "Bia", "senha-bem-longa-1");
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });

async function call(m, p, req) {
  const route = profileRouter.stack ? null : null;
  const r = profileRouter.routes?.find((x) => x.method === m && x.path === p);
  assert.ok(r, `${m} ${p}`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => { res.json = (b) => ((res.body = b), resolve(res), res); const next = (e) => { if (e) return reject(e); const h = r.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); }; next(); });
}
const R = (m, p, auth, body = {}) => call(m, p, { auth, params: {}, body, query: {}, ip: "1.1.1.1" });

// escuta SSE de cada pessoa
const events = { [ana.id]: [], [bia.id]: [] };
for (const u of [ana, bia]) {
  getChatHub().add({ subjectId: u.id, res: { write: (t) => { events[u.id].push(t); return true; }, end() {} } });
}
const unlocksAll = (u) => events[u.id].filter((t) => t.startsWith("event: achievement_unlocked")).map((t) => JSON.parse(t.split("\ndata: ")[1].split("\n")[0]));
// Os sons do soundboard têm as próprias conquistas ("s-...", veja routes38); aqui só as principais.
const unlocks = (u) => unlocksAll(u).filter((e) => !e.achievementId.startsWith("s-"));
const stats = (u) => db.get().users.find((x) => x.id === u.id).stats;
const set = (u, patch) => db.update((d) => { const x = d.users.find((y) => y.id === u.id); x.stats = { ...(x.stats ?? { callSeconds: 0, streamSeconds: 0, watchSeconds: 0, messages: 0, activeDays: 0, lastDay: "" }), ...patch }; });

// --- mensagem que completa a meta
const msg = ACHIEVEMENTS.find((a) => a.metric === "messages" && !a.window);
assert.ok(msg, "existe conquista de mensagens permanente");
await set(ana, { messages: msg.target - 1 });
await recordMessage(db, ana.id);
let got = unlocks(ana);
assert.equal(got.length, 1, "um evento");
assert.equal(got[0].achievementId, msg.id);
assert.equal(got[0].name, msg.name);
assert.equal(typeof got[0].description, "string");
assert.deepEqual(got[0].rewards, msg.rewards);
assert.equal(unlocks(bia).length, 0, "só quem ganhou recebe");
assert.deepEqual(db.get().users.find((u) => u.id === ana.id).achievementsUnseen, [msg.id]);

// --- não repete
await recordMessage(db, ana.id);
assert.equal(unlocks(ana).length, 1, "não avisa de novo");
assert.deepEqual(db.get().users.find((u) => u.id === ana.id).achievementsUnseen, [msg.id], "sem id duplicado");

// --- chamada com mais gente: tempo em chamada
const voz = ACHIEVEMENTS.find((a) => a.metric === "callSeconds" && !a.window);
await set(bia, { callSeconds: voz.target - 30 });
const room = { name: "r", participants: [{ identity: `${bia.id}.a` }, { identity: `${ana.id}.b` }] };
await creditPresence(db, [room], 60);
const biaGot = unlocks(bia);
assert.ok(biaGot.some((e) => e.achievementId === voz.id), "bia ganhou a de voz");
assert.ok(unlocks(ana).every((e) => e.achievementId === msg.id), "ana não recebeu a de bia");

// --- assistindo
const watchA = ACHIEVEMENTS.find((a) => a.metric === "watchSeconds" && !a.window);
if (watchA) {
  resetWatchMemory();
  await set(bia, { watchSeconds: watchA.target - 10 });
  const room2 = { name: "r", participants: [{ identity: `${bia.id}.a` }, { identity: `${ana.id}.b`, sharing: true }] };
  assert.equal(await creditWatching(db, [room2], bia.id), true);
  assert.ok(unlocks(bia).some((e) => e.achievementId === watchA.id), "assistir também avisa");
}

// --- anúncio com id inexistente é ignorado, nunca lança
assert.equal(announceUnlocks(ana.id, ["nao-existe"]), 0);

// --- rotas
let r = await R("GET", "/achievements/unseen", au(ana));
assert.deepEqual(r.body.ids, [msg.id]);
r = await R("GET", "/collection", au(ana));
assert.deepEqual(r.body.unseenAchievements, [msg.id]);

r = await R("POST", "/achievements/seen", au(ana), { ids: "tudo" }); assert.equal(r.statusCode, 400);
r = await R("POST", "/achievements/seen", au(ana), { ids: [1] }); assert.equal(r.statusCode, 400);
r = await R("POST", "/achievements/seen", au(ana), { ids: Array(101).fill("x") }); assert.equal(r.statusCode, 400);
r = await R("POST", "/achievements/seen", au(ana), { ids: ["outra"] }); assert.deepEqual(r.body.ids, [msg.id], "id que não é dela não limpa o resto");
r = await R("POST", "/achievements/seen", au(ana), { ids: [msg.id] }); assert.deepEqual(r.body.ids, []);
assert.equal(db.get().users.find((u) => u.id === ana.id).achievementsUnseen, undefined, "campo some quando vazio");
r = await R("GET", "/collection", au(ana)); assert.deepEqual(r.body.unseenAchievements, []);

// bia: várias não vistas, "ver tudo"
const biaUnseen = (await R("GET", "/achievements/unseen", au(bia))).body.ids;
assert.ok(biaUnseen.length >= 1);
r = await R("POST", "/achievements/seen", au(bia), {}); assert.deepEqual(r.body.ids, []);
assert.deepEqual((await R("GET", "/achievements/unseen", au(bia))).body.ids, []);

// convidado não tem rota (requireAccount)
r = await R("GET", "/achievements/unseen", { kind: "guest", subjectId: "g1", displayName: "V" }); assert.equal(r.statusCode, 403);
console.log("routes30 ok");
