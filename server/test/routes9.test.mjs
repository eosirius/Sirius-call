import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { initPhotoStore } from "../.test-build/profile/photoStore.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { profileRouter } from "../.test-build/routes/profile.js";
import { ACHIEVEMENT_AVATAR_IDS, isValidAvatar, profileFromMetadata, profileToMetadata, isOrionId } from "../.test-build/profile/avatars.js";
import { AVATAR_REWARDS, avatarRewardOverview, isAvatarUnlocked, validateAvatarRewards } from "../.test-build/profile/avatarRewards.js";
import { ACHIEVEMENTS } from "../.test-build/profile/achievements.js";
import { getAvatar, getPublicProfile } from "../.test-build/profile/profile.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e9r-"));
const db = await initDatabase(dir);
await initPhotoStore(dir);
const route = (m, p) => profileRouter.routes.find((r) => r.method === m && r.path === p);
async function call(m, p, req) {
  const rt = route(m, p); assert.ok(rt, `${m} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = rt.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const A = (u) => ({ kind: "user", subjectId: u.id, displayName: u.name });
const ach = (ids) => Object.fromEntries(ids.map((id) => [id, Date.now()]));

// ---- catálogo e regras
assert.deepEqual(validateAvatarRewards(), [], "toda regra aponta para conquistas que existem");
assert.equal(AVATAR_REWARDS.length, ACHIEVEMENT_AVATAR_IDS.length);
for (const id of ACHIEVEMENT_AVATAR_IDS) { assert.ok(isValidAvatar(`p:${id}`)); assert.equal(isOrionId(id), false, "fora dos bonecos livres (cadastro/convidado)"); }
assert.equal(isValidAvatar("p:xyz"), false);
const usoIds = ACHIEVEMENTS.filter((a) => a.group === "uso").map((a) => a.id);
assert.deepEqual(AVATAR_REWARDS.find((r) => r.id === "guardiao").requires, usoIds, "Guardião = todas as de uso (sem as de temporada)");

// ---- contas: nova (nada), com conquistas isoladas, com todas as de uso
const nova = await registerUser(db, "Nova", "senha-bem-longa-1");
const voz = await registerUser(db, "Voz", "senha-bem-longa-1");
const tudo = await registerUser(db, "Tudo", "senha-bem-longa-1");
await db.update((d) => {
  d.users.find((u) => u.id === voz.id).achievements = ach(["voz-50h", "chat-100"]);
  d.users.find((u) => u.id === tudo.id).achievements = ach(usoIds);
});
const U = (u) => db.get().users.find((x) => x.id === u.id);
assert.deepEqual(avatarRewardOverview(U(nova)).filter((a) => a.unlocked), []);
assert.deepEqual(avatarRewardOverview(U(voz)).filter((a) => a.unlocked).map((a) => a.id).sort(), ["campeao", "sombra"]);
assert.equal(isAvatarUnlocked("guardiao", U(tudo)), true);
assert.equal(isAvatarUnlocked("guardiao", U(voz)), false);
// só as de temporada não bastam para o Guardião, e uma de uso faltando também não
await db.update((d) => { d.users.find((u) => u.id === voz.id).achievements = { ...ach(usoIds.slice(1)), "pioneiro-2026": 1 }; });
assert.equal(isAvatarUnlocked("guardiao", U(voz)), false, "falta uma de uso");
await db.update((d) => { d.users.find((u) => u.id === voz.id).achievements = ach(["voz-50h", "chat-100"]); });

// ---- PUT /avatar
const put = (auth, preset) => call("PUT", "/avatar", { auth, body: { preset }, params: {} });
let r = await put(A(nova), "campeao");
assert.equal(r.statusCode, 403); assert.match(r.body.error, /Rádio Sirius/, "diz qual conquista falta");
assert.equal(getAvatar(db, A(nova)), null, "nada foi salvo");
r = await put(A(voz), "campeao"); assert.equal(r.statusCode, 200); assert.equal(r.body.avatar, "p:campeao");
assert.equal(getAvatar(db, A(voz)), "p:campeao");
r = await put(A(voz), "lenda"); assert.equal(r.statusCode, 403); assert.match(r.body.error, /Constância/);
assert.equal(getAvatar(db, A(voz)), "p:campeao", "recusa não troca o avatar atual");
r = await put(A(voz), "rigel"); assert.equal(r.statusCode, 200, "os bonecos livres seguem iguais");
r = await put(A(voz), "sombra"); assert.equal(r.statusCode, 200);
r = await put(A(voz), "xyz"); assert.equal(r.statusCode, 400);
r = await put(A(tudo), "guardiao"); assert.equal(r.statusCode, 200);
// convidado: nunca
const guest = { kind: "guest", subjectId: "gst_1" };
await db.update((d) => d.sessions.push({ tokenHash: "h", kind: "guest", subjectId: "gst_1", displayName: "V", createdAt: Date.now(), expiresAt: Date.now() + 1e9 }));
r = await put(guest, "campeao"); assert.equal(r.statusCode, 403); assert.match(r.body.error, /conta/);
r = await put(guest, "rigel"); assert.equal(r.statusCode, 200, "convidado segue com os livres");

// ---- defesa na leitura: avatar de conquista sem a conquista (dado antigo/adulterado) não é publicado
await db.update((d) => { d.users.find((u) => u.id === nova.id).avatar = "p:campeao"; d.sessions.find((s) => s.subjectId === "gst_1").avatar = "p:guardiao"; });
assert.equal(getAvatar(db, A(nova)), null);
assert.equal(getPublicProfile(db, A(nova)).avatar, null);
assert.equal(getAvatar(db, guest), null);
// conquista continua valendo: quem ganhou mantém
assert.equal(getAvatar(db, A(tudo)), "p:guardiao");
// metadata da chamada aceita o formato
assert.equal(profileFromMetadata(profileToMetadata({ avatar: "p:mestre", banner: null, frame: null, badge: null })).avatar, "p:mestre");

// ---- GET /collection traz os avatares e não mexe no resto
r = await call("GET", "/collection", { auth: A(voz), body: {}, params: {} });
assert.equal(r.statusCode, 200);
assert.deepEqual(r.body.avatars.filter((a) => a.unlocked).map((a) => a.id).sort(), ["campeao", "sombra"]);
assert.deepEqual(r.body.avatars.find((a) => a.id === "campeao").requires, ["voz-50h"]);
assert.ok(Array.isArray(r.body.achievements) && r.body.achievements.length === ACHIEVEMENTS.length);
assert.ok(r.body.banners && r.body.frames && r.body.badges && r.body.stats);
assert.equal(r.body.achievements.find((a) => a.id === "voz-50h").unlocked, true, "conquistas já ganhas seguem ativas");

console.log("avatares de conquista: ok");
