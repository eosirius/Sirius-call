import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { initPhotoStore } from "../.test-build/profile/photoStore.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { profileRouter } from "../.test-build/routes/profile.js";
import { calls } from "../.test-build/services/livekit.js";

const DAY = 86400000;
const dir = await mkdtemp(path.join(os.tmpdir(), "e5-"));
const db = await initDatabase(dir);
const photos = await initPhotoStore(dir);

const handlerOf = (router, method, p) => router.routes.find((r) => r.method === method && r.path === p);
function fakeRes() { const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); return res; }
async function call(route, req) {
  const res = fakeRes(); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    res.end = (b) => ((res.body = b), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n - 4, 3)]);

// contas: nova (1 dia), de 40 dias, antiga (800 dias com banner removido y3), convidado
const fresh = await registerUser(db, "Nova", "senha-bem-longa-1");
const mid = await registerUser(db, "Meio", "senha-bem-longa-1");
const old = await registerUser(db, "Antiga", "senha-bem-longa-1");
await db.update((d) => {
  d.users.find((u) => u.id === mid.id).createdAt = Date.now() - 40 * DAY;
  const o = d.users.find((u) => u.id === old.id); o.createdAt = Date.now() - 800 * DAY; o.banner = "y3";
});
const A = (u) => ({ kind: "user", subjectId: u.id });
const guest = { kind: "guest", subjectId: "gst_1" };
const route = (m, p) => handlerOf(profileRouter, m, p);

// ---- GET /collection (conta antiga com id antigo)
let r = await call(route("GET", "/collection"), { auth: A(old) });
assert.equal(r.body.banners.banner, "m12", "y3 virou m12");
assert.equal(r.body.frames.frame, null);
assert.equal(r.body.ageDays, 800);
assert.equal(r.body.frames.next, null);
// conta de 40 dias
r = await call(route("GET", "/collection"), { auth: A(mid) });
assert.deepEqual(r.body.banners.items.filter((i) => i.kind === "reward" && i.unlocked).map((i) => i.id), ["d3", "d7", "m1"]);
assert.deepEqual(r.body.frames.items.filter((i) => i.unlocked).map((i) => i.id), ["fw1", "fm1"]);
assert.equal(r.body.frames.next.id, "fm2");
// convidado é barrado nas rotas de conta
for (const [m, p] of [["GET", "/collection"], ["GET", "/frames"], ["PUT", "/frame"], ["PUT", "/banner-photo"], ["DELETE", "/banner-photo"]]) {
  r = await call(route(m, p), { auth: guest, body: {} });
  assert.equal(r.statusCode, 403, `${m} ${p} convidado`);
}

// ---- PUT /frame
r = await call(route("PUT", "/frame"), { auth: A(mid), body: { frame: "fm2" } });
assert.equal(r.statusCode, 403, "moldura de 2 meses trancada aos 40 dias");
r = await call(route("PUT", "/frame"), { auth: A(mid), body: { frame: "zzz" } });
assert.equal(r.statusCode, 400);
r = await call(route("PUT", "/frame"), { auth: A(mid), body: { frame: "constructor" } });
assert.equal(r.statusCode, 400);
r = await call(route("PUT", "/frame"), { auth: A(mid), body: {} });
assert.equal(r.statusCode, 400, "sem o campo é inválido");
r = await call(route("PUT", "/frame"), { auth: A(mid), body: { frame: "fm1" } });
assert.deepEqual(r.body, { frame: "fm1" });
assert.deepEqual(calls.at(-1), [mid.id, { avatar: null, banner: null, frame: "fm1", badge: null }], "avisou o LiveKit com a moldura");
r = await call(route("PUT", "/frame"), { auth: A(fresh), body: { frame: "fw1" } });
assert.equal(r.statusCode, 403, "conta de 0 dias não tem moldura de 7 dias");
r = await call(route("PUT", "/frame"), { auth: A(mid), body: { frame: null } });
assert.deepEqual(r.body, { frame: null });

// ---- PUT /banner
r = await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: "m2" } });
assert.equal(r.statusCode, 403);
r = await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: "y1" } });
assert.equal(r.statusCode, 400, "id antigo não é mais aceito");
r = await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: "m1" } });
assert.deepEqual(r.body, { banner: "m1" });
r = await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: "sirius" } });
assert.deepEqual(r.body, { banner: "sirius" });
// foto de outra pessoa não vale
const foreign = await photos.save(jpeg(5000), "banner");
r = await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: `u:${foreign}` } });
assert.equal(r.statusCode, 403, "não usa a foto dos outros");

// ---- PUT /banner-photo
const put = route("PUT", "/banner-photo");
r = await call(put, { auth: A(mid), body: {} });
assert.equal(r.statusCode, 415);
r = await call(put, { auth: A(mid), body: Buffer.from("<svg onload=alert(1)></svg>") });
assert.equal(r.statusCode, 400);
r = await call(put, { auth: A(mid), body: jpeg(161 * 1024) });
assert.equal(r.statusCode, 400, "mais de 160 KB");
r = await call(put, { auth: A(mid), body: jpeg(100 * 1024) });
assert.equal(r.statusCode, 200);
const k1 = r.body.photoKey;
assert.equal(r.body.banner, `u:${k1}`);
assert.deepEqual(calls.at(-1)[1], { avatar: null, banner: `u:${k1}`, frame: null, badge: null });
assert.ok(await photos.read(k1));
r = await call(route("GET", "/banners"), { auth: A(mid) });
assert.equal(r.body.banner, `u:${k1}`); assert.equal(r.body.photoKey, k1);
// trocar a foto apaga a anterior
r = await call(put, { auth: A(mid), body: jpeg(50 * 1024) });
const k2 = r.body.photoKey;
assert.notEqual(k1, k2); assert.equal(await photos.read(k1), null, "foto antiga removida"); assert.ok(await photos.read(k2));
// escolher preset mantém a foto guardada; voltar para a foto funciona
await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: "carina" } });
r = await call(route("GET", "/banners"), { auth: A(mid) });
assert.equal(r.body.banner, "carina"); assert.equal(r.body.photoKey, k2);
r = await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: `u:${k2}` } });
assert.deepEqual(r.body, { banner: `u:${k2}` });
// limite de 413 do corpo (o express.raw de mentira repassa o erro)
r = await call(put, { auth: A(mid), body: jpeg(100), fakeRawError: Object.assign(new Error("big"), { status: 413 }) });
assert.equal(r.statusCode, 413);
// DELETE
r = await call(route("DELETE", "/banner-photo"), { auth: A(mid) });
assert.deepEqual(r.body, { banner: null }, "a foto estava em uso: fica sem banner");
assert.equal(await photos.read(k2), null);
r = await call(route("DELETE", "/banner-photo"), { auth: A(mid) });
assert.equal(r.statusCode, 200, "apagar sem foto é inofensivo");

// ---- limite de envios de foto (20 por hora por conta, compartilhado)
let last;
for (let i = 0; i < 25; i++) last = await call(put, { auth: A(old), body: jpeg(2000) });
assert.equal(last.statusCode, 429);

// ---- Etapa 5b: coleção com conquistas, selo, atividade
const { activityRouter } = await import("../.test-build/routes/activity.js");
const { setRooms } = await import("../.test-build/services/livekit.js");
const act = await import("../.test-build/profile/activity.js");
r = await call(route("GET", "/collection"), { auth: A(mid) });
assert.equal(r.body.achievements.length, 12);
assert.equal(r.body.badges.items.length, 6);
assert.equal(r.body.badges.badge, null);
assert.ok(r.body.badges.items.every((i) => !i.unlocked));
assert.deepEqual(r.body.stats, { callSeconds: 0, streamSeconds: 0, watchSeconds: 0, messages: 0, activeDays: 0, streak: 0, bestStreak: 0 });
assert.equal(typeof r.body.now, "number");
assert.equal(r.body.banners.items.filter((i) => i.kind === "achievement").length, 4);
// selo: 403 antes de ganhar, 400 se inválido, convidado barrado
r = await call(route("PUT", "/badge"), { auth: A(mid), body: { badge: "bg_voz" } }); assert.equal(r.statusCode, 403);
r = await call(route("PUT", "/badge"), { auth: A(mid), body: { badge: "xx" } }); assert.equal(r.statusCode, 400);
r = await call(route("PUT", "/badge"), { auth: A(mid), body: {} }); assert.equal(r.statusCode, 400);
r = await call(route("PUT", "/badge"), { auth: guest, body: { badge: null } }); assert.equal(r.statusCode, 403);
// banner/moldura de conquista: 403 antes
r = await call(route("PUT", "/banner"), { auth: A(mid), body: { banner: "ab_voz" } }); assert.equal(r.statusCode, 403);
r = await call(route("PUT", "/frame"), { auth: A(mid), body: { frame: "af_chat" } }); assert.equal(r.statusCode, 403);
// ganhar por uso: 1 h de chamada => selo; a rota deixa escolher
const live = (name, ...ps) => ({ name, participants: ps.map(([identity, sharing]) => ({ identity, sharing: !!sharing })) });
for (let i = 0; i < 60; i++) await act.creditPresence(db, [live("q", [`${mid.id}.a`], [`${old.id}.b`])], 60, Date.now());
r = await call(route("GET", "/collection"), { auth: A(mid) });
assert.equal(r.body.achievements.find((x) => x.id === "voz-1h").unlocked, true);
assert.equal(r.body.stats.callSeconds, 3600);
assert.equal(r.body.badges.items.find((i) => i.id === "bg_voz").unlocked, true);
r = await call(route("PUT", "/badge"), { auth: A(mid), body: { badge: "bg_voz" } });
assert.deepEqual(r.body, { badge: "bg_voz" });
assert.deepEqual(calls.at(-1)[1].badge, "bg_voz");
r = await call(route("PUT", "/badge"), { auth: A(mid), body: { badge: null } });
assert.deepEqual(r.body, { badge: null });
// /api/activity/watching
const watch = activityRouter.routes.find((x) => x.path === "/watching");
r = await call(watch, { auth: guest });
assert.equal(r.statusCode, 403);
setRooms([live("q", [`${mid.id}.a`], [`${old.id}.b`, true])]);
r = await call(watch, { auth: A(mid) });
assert.deepEqual(r.body, { credited: true });
r = await call(watch, { auth: A(mid) });
assert.deepEqual(r.body, { credited: false }, "dois avisos seguidos: só o primeiro conta");
r = await call(route("GET", "/collection"), { auth: A(mid) });
assert.equal(r.body.stats.watchSeconds, 60);
setRooms([]);
console.log("rotas ok");
process.exit(0);
