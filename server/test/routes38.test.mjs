// Sons do soundboard que se ganham por conquistas fáceis (profile/soundRewards.ts): catálogo, metas, avisos, rotas e
// o cuidado de não mexer nas conquistas principais (banners, molduras, selos, avatares e figurinhas raras).
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { profileRouter } from "../.test-build/routes/profile.js";
import { getChatHub } from "../.test-build/chat/hub.js";
import { recordMessage, creditPresence } from "../.test-build/profile/activity.js";
import { ACHIEVEMENTS, achievementOverview, awardEarned, unlockPayload } from "../.test-build/profile/achievements.js";
import { announceUnlocks } from "../.test-build/profile/unlocks.js";
import {
  SOUND_REWARDS, SOUND_REWARD_IDS, awardSoundRewards, isSoundRewardId, isSoundUnlocked, soundBatchPayload, soundOverview, soundUnlockPayload, validateSoundRewards,
} from "../.test-build/profile/soundRewards.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e38-"));
const db = await initDatabase(dir);
const ana = await registerUser(db, "Ana", "senha-bem-longa-1");
const bia = await registerUser(db, "Bia", "senha-bem-longa-1");
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const U = (u) => db.get().users.find((x) => x.id === u.id);

async function call(m, p, req) {
  const r = profileRouter.routes.find((x) => x.method === m && x.path === p);
  assert.ok(r, `${m} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    const next = (e) => { if (e) return reject(e); const h = r.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const R = (m, p, auth) => call(m, p, { auth, params: {}, body: {}, query: {}, ip: "1.1.1.1" });
const setStats = (u, patch) => db.update((d) => {
  const x = d.users.find((y) => y.id === u.id);
  x.stats = { ...(x.stats ?? { callSeconds: 0, streamSeconds: 0, watchSeconds: 0, messages: 0, activeDays: 0, lastDay: "" }), ...patch };
});

// ---- catálogo
assert.deepEqual(validateSoundRewards(), [], "catálogo de sons coerente");
assert.equal(SOUND_REWARDS.length, 27);
assert.equal(new Set(SOUND_REWARD_IDS).size, 27, "ids únicos");
assert.equal(new Set(SOUND_REWARDS.map((r) => r.achievementId)).size, 27, "conquistas únicas");
for (const r of SOUND_REWARDS) {
  assert.ok(r.achievementId.startsWith("s-"), r.id);
  assert.ok(/^[a-z0-9]{3,14}$/.test(r.id), r.id);
  assert.ok(r.target > 0 && r.name && r.description, r.id);
  assert.equal(ACHIEVEMENTS.some((a) => a.id === r.achievementId), false, "não se mistura com o catálogo principal");
}
// "bestas": a mais difícil de cada tipo continua pequena
const hard = { messages: 40, callSeconds: 45 * 60, activeDays: 5, streamSeconds: 5 * 60, watchSeconds: 5 * 60 };
for (const r of SOUND_REWARDS) assert.ok(r.target <= hard[r.metric], `${r.id} é fácil (${r.target} <= ${hard[r.metric]})`);
assert.equal(isSoundRewardId("cr7bomdia"), true);
assert.equal(isSoundRewardId("airhorn"), false, "os sons básicos não precisam de conquista");
assert.equal(isSoundRewardId(42), false);

// ---- paridade com o client (ids e arquivos)
const clientCatalog = await readFile(new URL("../../client/src/lib/soundboard/catalog.ts", import.meta.url), "utf8");
const clientIds = [...clientCatalog.matchAll(/earned\(\s*"([a-z0-9]+)"/g)].map((m) => m[1]);
assert.deepEqual([...clientIds].sort(), [...SOUND_REWARD_IDS].sort(), "client e servidor têm os mesmos 27 sons de conquista");
for (const id of SOUND_REWARD_IDS) {
  const file = await readFile(new URL(`../../client/public/soundboard/${id}.mp3`, import.meta.url));
  assert.ok(file.length > 2000 && file.length <= 512 * 1024, `${id}.mp3 existe e cabe em 512 KB`);
}

// ---- metas
const fresh = { achievements: {}, stats: { callSeconds: 0, streamSeconds: 0, watchSeconds: 0, messages: 0, activeDays: 0, lastDay: "" } };
assert.deepEqual(awardSoundRewards({ ...fresh, achievements: {} }, 1), [], "conta nova não ganha nada");
const u1 = { achievements: {}, stats: { ...fresh.stats, messages: 1 } };
assert.deepEqual(awardSoundRewards(u1, 123), ["s-msg-1"], "a primeira mensagem abre o Bom dia");
assert.equal(u1.achievements["s-msg-1"], 123);
assert.equal(isSoundUnlocked("cr7bomdia", u1), true);
assert.equal(isSoundUnlocked("faaah", u1), false);
assert.deepEqual(awardSoundRewards(u1, 999), [], "não repete");
assert.equal(u1.achievements["s-msg-1"], 123, "a data original fica");
const u2 = { achievements: {}, stats: { ...fresh.stats, callSeconds: 59 } };
assert.deepEqual(awardSoundRewards(u2, 1), [], "59 s ainda não é 1 min");
u2.stats.callSeconds = 60;
assert.deepEqual(awardSoundRewards(u2, 1), ["s-voz-1m"]);
const u3 = { achievements: {}, stats: { ...fresh.stats, activeDays: 5, streamSeconds: 300, watchSeconds: 300 } };
assert.equal(awardSoundRewards(u3, 1).length, 11, "5 dias + 3 de transmissão + 3 de assistir");
assert.equal(isSoundUnlocked("anonovo", u3) && isSoundUnlocked("fortin", u3) && isSoundUnlocked("freio", u3) && isSoundUnlocked("corinthians", u3), true);
const everything = { achievements: {}, stats: { callSeconds: 99999, streamSeconds: 99999, watchSeconds: 99999, messages: 99999, activeDays: 99, lastDay: "" } };
assert.equal(awardSoundRewards(everything, 1).length, 27, "com bastante uso, todos abrem");
assert.equal(isSoundUnlocked("zzz", everything), false);
assert.equal(isSoundUnlocked("cr7bomdia", null), false);

// ---- visão geral (progresso)
const ov = soundOverview({ achievements: {}, stats: { ...fresh.stats, messages: 7 } });
assert.equal(ov.length, 27);
const faaah = ov.find((s) => s.id === "faaah");
assert.equal(faaah.unlocked, false); assert.equal(faaah.unlockedAt, null);
assert.equal(faaah.achievement.progress, 3, "o progresso para na meta");
assert.equal(ov.find((s) => s.id === "aichaves").achievement.progress, 5);
assert.equal(ov.find((s) => s.id === "craude").achievement.progress, 7);
assert.equal(soundOverview(null).every((s) => !s.unlocked && s.achievement.progress === 0), true);
assert.equal(soundOverview(everything.achievements && { achievements: { "s-msg-1": 5 }, stats: fresh.stats }).find((s) => s.id === "cr7bomdia").unlockedAt, 5);

// ---- avisos
assert.deepEqual(soundUnlockPayload("s-msg-1").rewards, [{ type: "sound", id: "cr7bomdia" }]);
assert.equal(soundUnlockPayload("nao-existe"), null);
assert.deepEqual(unlockPayload("s-msg-1"), soundUnlockPayload("s-msg-1"), "unlockPayload cai no catálogo de sons");
assert.equal(unlockPayload("chat-100") !== null, true, "as principais seguem iguais");
const batch = soundBatchPayload(SOUND_REWARDS.map((r) => r.achievementId));
assert.equal(batch.rewards.length, 6, "o aviso em lote mostra só alguns sons");
assert.match(batch.description, /27 sons/);
assert.equal(soundBatchPayload(["x"]), null);

const events = { [ana.id]: [], [bia.id]: [] };
for (const u of [ana, bia]) getChatHub().add({ subjectId: u.id, res: { write: (t) => { events[u.id].push(t); return true; }, end() {} } });
const got = (u) => events[u.id].filter((t) => t.startsWith("event: achievement_unlocked")).map((t) => JSON.parse(t.split("\ndata: ")[1].split("\n")[0])).filter((e) => e.achievementId.startsWith("s-")); // só as de som

// 1 mensagem: abre o Bom dia e, como é o primeiro dia de uso, o "Nem é ano novo ainda" (um aviso para cada som)
await recordMessage(db, ana.id);
let list = got(ana);
assert.deepEqual(list.map((e) => e.achievementId).sort(), ["s-dia-1", "s-msg-1"]);
assert.deepEqual(list.find((e) => e.achievementId === "s-msg-1").rewards, [{ type: "sound", id: "cr7bomdia" }]);
assert.equal(U(ana).achievements["s-msg-1"] !== undefined, true);
assert.equal((U(ana).achievementsUnseen ?? []).some((id) => id.startsWith("s-")), false, "sons não entram no selo Novo das conquistas");
assert.equal(got(bia).length, 0, "só quem ganhou é avisado");
// 3 mensagens: abre o FAAAH (sem repetir os avisos anteriores)
await recordMessage(db, ana.id); await recordMessage(db, ana.id);
list = got(ana);
assert.deepEqual(list.map((e) => e.achievementId).sort(), ["s-dia-1", "s-msg-1", "s-msg-3"]);
// retroativo: quem já tinha muito uso recebe tudo junto, num aviso só
await setStats(bia, { messages: 100, callSeconds: 3600, activeDays: 6 });
await recordMessage(db, bia.id);
list = got(bia);
const soundEvents = list.filter((e) => e.achievementId.startsWith("s-"));
assert.equal(soundEvents.length, 1, "um aviso agrupado em vez de uma chuva");
assert.equal(soundEvents[0].achievementId, "s-lote");
assert.ok(Object.keys(U(bia).achievements).filter((k) => k.startsWith("s-")).length >= 20, "todas foram gravadas");
// presença em chamada também abre sons
const room = { name: "r", participants: [{ identity: `${ana.id}.a` }, { identity: `${bia.id}.b` }] };
await creditPresence(db, [room], 60);
assert.equal(isSoundUnlocked("sixseven", U(ana)), true, "1 min de chamada abre o 67");

// ---- não mexe nas conquistas principais
const mainBefore = achievementOverview(U(ana)).length;
assert.equal(mainBefore, ACHIEVEMENTS.length, "a lista de conquistas principais não ganhou as de som");
assert.equal(awardEarned({ ...U(ana), achievements: { ...U(ana).achievements } }, Date.now()).some((id) => !id.startsWith("s-")), false, "nada de principal ganho de graça");

// ---- rotas
let r = await R("GET", "/sounds", au(ana));
assert.equal(r.statusCode, 200);
assert.equal(r.body.guest, false);
assert.equal(r.body.sounds.length, 27);
assert.equal(r.body.sounds.find((s) => s.id === "cr7bomdia").unlocked, true);
assert.equal(r.body.sounds.find((s) => s.id === "corno").unlocked, false);
r = await R("GET", "/sounds", { kind: "guest", subjectId: "g-1", displayName: "Visita" });
assert.equal(r.statusCode, 200);
assert.equal(r.body.guest, true);
assert.equal(r.body.sounds.every((s) => !s.unlocked), true, "convidado não ganha sons");
r = await R("GET", "/collection", au(ana));
assert.equal(r.statusCode, 200);
assert.equal(r.body.sounds.length, 27, "a Coleção traz os sons");
assert.equal(r.body.achievements.length, ACHIEVEMENTS.length);
// o servidor não vaza dados de outra conta
assert.equal(JSON.stringify(r.body.sounds).includes(bia.id), false);

// anunciar id desconhecido continua sem lançar
assert.equal(announceUnlocks(ana.id, ["s-nao-existe"]), 0);

console.log("routes38 ok");
