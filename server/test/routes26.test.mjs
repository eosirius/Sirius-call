import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { tokenRouter } from "../.test-build/routes/token.js";
import { createChannel, createGroup, leaveGroup } from "../.test-build/groups/groups.js";
import { setEveryonePermissions } from "../.test-build/groups/customRoles.js";
import { buildGroupViews } from "../.test-build/groups/view.js";
import { applyGroupCallAccess, applyStageAccess, callAccessOf, runStageAutoPromote } from "../.test-build/services/groupAccess.js";
import { permissionsOf, standingOf, everyoneOf } from "../.test-build/groups/roles.js";
import { setMemberTimeout } from "../.test-build/groups/moderation.js";
import { AUTO_PROMOTE_OPTIONS, STAGE_LIMITS, autoPromoteDue, buildStageView, closeStage, inviteToStage, lowerHand, newStageRecord, openStage, parseStageText, raiseHand, removeFromStage, resetStageSession, stageRoleOf, updateStage } from "../.test-build/groups/stage.js";
import * as lk from "../.test-build/services/livekit.js";

const MIN = 60_000;
const dir = await mkdtemp(path.join(os.tmpdir(), "e26-"));
const db = await initDatabase(dir);
setMessageStore(await openFileMessageStore(dir));
for (const n of ["Olga", "Ana", "Beto", "Cris", "Dora", "Eva"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A, B, C, D, E] = [au(U.Olga), au(U.Ana), au(U.Beto), au(U.Cris), au(U.Dora), au(U.Eva)];
const GUEST = { kind: "guest", subjectId: "guest_xyz", displayName: "Visita" };
const g = (await createGroup(db, U.Olga.id, "Nave")).value;
const voice = g.channels[0].id;
await db.update((d) => {
  const gr = d.groups.find((x) => x.id === g.id);
  for (const u of [U.Ana, U.Beto, U.Cris, U.Dora, U.Eva]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; }
  gr.memberIds.push(GUEST.subjectId);
  gr.moderatorIds = [U.Beto.id];
  gr.roles = [
    { id: "rol_stage", name: "Produção", color: null, icon: null, hoist: false, mentionable: false, permissions: ["stage.moderate"], createdAt: 1 },
    { id: "rol_talk", name: "Palestrante", color: null, icon: null, hoist: false, mentionable: false, permissions: ["stage.speak"], createdAt: 1 },
  ];
  gr.roleAssignments = { [U.Cris.id]: ["rol_stage"], [U.Dora.id]: ["rol_talk"] };
});
const group = () => db.get().groups.find((x) => x.id === g.id);
const T = 1_800_000_000_000;

// ---------- regras puras ----------
assert.deepEqual(parseStageText("  AMA   com\n o time ", 80, false), { ok: true, value: "AMA com o time" });
assert.deepEqual(parseStageText(undefined, 80, false), { ok: true, value: undefined });
assert.deepEqual(parseStageText(null, 80, false), { ok: true, value: null });
assert.deepEqual(parseStageText("   ", 80, false), { ok: true, value: null });
assert.equal(parseStageText("x".repeat(81), 80, false).ok, false); assert.equal(parseStageText(5, 80, false).ok, false);
assert.equal(parseStageText("linha 1\n\n\n\nlinha 2", 300, true).value, "linha 1\n\nlinha 2");
assert.deepEqual([...AUTO_PROMOTE_OPTIONS], [0, 1, 2, 5, 10, 15, 30]);

// ---------- permissões ----------
const perms = (u) => permissionsOf(standingOf(group(), u.id));
for (const p of ["stage.moderate", "stage.speak", "stage.request"]) assert.ok(perms(U.Olga).includes(p), `Comandante ${p}`);
for (const p of ["stage.moderate", "stage.speak", "stage.request"]) assert.ok(perms(U.Beto).includes(p), `Oficial ${p}`);
assert.deepEqual(perms(U.Ana).filter((p) => p.startsWith("stage.")), ["stage.request"], "Tripulante só levanta a mão");
assert.ok(perms(U.Cris).includes("stage.moderate") && !perms(U.Cris).includes("stage.speak"));
assert.ok(perms(U.Dora).includes("stage.speak") && !perms(U.Dora).includes("stage.moderate"));

// ---------- criar o canal de palco (rotas) ----------
const realNow = Date.now.bind(Date); let skew = 0; let step = 1_500; Date.now = () => realNow() + skew;
async function call(router, m, p, req) {
  skew += step;
  const route = router.routes.find((x) => x.method === m && x.path === p); assert.ok(route, `${m} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.set = () => res; let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (v) => ((res.body = v), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const R = (m, p, auth, params, body = {}) => call(groupsRouter, m, p, { auth, params: { groupId: g.id, ...params }, body, query: {}, headers: {}, header: () => "" });
let r = await R("POST", "/:groupId/channels", A, {}, { name: "Palco", type: "stage" }); assert.equal(r.statusCode, 403);
r = await R("POST", "/:groupId/channels", O, {}, { name: "Palco", type: "bogus" }); assert.equal(r.statusCode, 400);
r = await R("POST", "/:groupId/channels", O, {}, { name: "Palco", type: "stage", topic: "x".repeat(81) }); assert.equal(r.statusCode, 400);
r = await R("POST", "/:groupId/channels", O, {}, { name: "Palco", type: "stage", description: "x".repeat(301) }); assert.equal(r.statusCode, 400);
assert.equal(group().channels.length, 1, "nada criado nos erros");
r = await R("POST", "/:groupId/channels", O, {}, { name: "Palco", type: "stage", topic: "AMA com o time", description: "Perguntas ao vivo" });
assert.equal(r.statusCode, 201, JSON.stringify(r.body)); assert.equal(r.body.channel.type, "stage");
const st = r.body.channel.id; const room = `ch:${st}`;
r = await R("POST", "/:groupId/channels", O, {}, { name: "Voz 2" }); assert.equal(r.statusCode, 201); assert.equal(r.body.channel.type, "voice");
const rec = group().channels.find((c) => c.id === st);
assert.equal(rec.type, "stage"); assert.equal(rec.stage.topic, "AMA com o time"); assert.equal(rec.stage.description, "Perguntas ao vivo");
assert.ok(group().audit.some((e) => e.action === "channel.create" && e.detail === "Palco (palco)"));
assert.equal(group().channels.find((c) => c.id === voice).type, undefined);

// ---------- papéis e acesso à chamada ----------
const role = (u) => stageRoleOf(group(), rec, u.id);
assert.equal(role(U.Olga), "moderator"); assert.equal(role(U.Beto), "moderator"); assert.equal(role(U.Cris), "moderator");
assert.equal(role(U.Dora), "speaker", "stage.speak entra falando"); assert.equal(role(U.Ana), "audience"); assert.equal(role(GUEST.subjectId ? { id: GUEST.subjectId } : null), "audience");
assert.equal(stageRoleOf(group(), rec, "ninguem"), null); assert.equal(stageRoleOf(group(), group().channels.find((c) => c.id === voice), U.Ana.id), null, "canal comum não tem papel");
const acc = (u, ch = rec) => callAccessOf(group(), u.id, Date.now(), ch);
assert.deepEqual(acc(U.Ana), { connect: true, speak: false, video: false, stageRole: "audience" });
assert.deepEqual(acc(U.Dora), { connect: true, speak: true, video: true, stageRole: "speaker" });
assert.deepEqual(acc(U.Beto), { connect: true, speak: true, video: true, stageRole: "moderator" });
assert.deepEqual(acc(U.Ana, group().channels.find((c) => c.id === voice)), { connect: true, speak: true, video: true }, "canal comum igual a antes");
assert.deepEqual(callAccessOf(group(), U.Ana.id), { connect: true, speak: true, video: true }, "sem canal igual a antes");
const pub = lk.publishPermissions(acc(U.Ana)); assert.equal(pub.canPublish, false, "plateia não publica no LiveKit");
// sem call.video para todos: speaker fala, mas sem câmera
await setEveryonePermissions(db, U.Olga.id, g.id, ["chat.send", "call.connect", "call.speak", "stage.request"], T);
assert.deepEqual(acc(U.Dora), { connect: true, speak: true, video: false, stageRole: "speaker" }, "câmera segue o cargo");
await setEveryonePermissions(db, U.Olga.id, g.id, ["chat.send", "chat.attach", "chat.react", "call.connect", "call.speak", "call.video", "stage.request"], T);
assert.equal(group().everyoneRev, 2);

// ---------- compatibilidade: lista de "todos" salva antes do palco ----------
await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); gr.everyonePermissions = ["chat.send", "call.connect"]; delete gr.everyoneRev; });
assert.ok(everyoneOf(group()).includes("stage.request"), "lista antiga continua podendo levantar a mão");
await db.update((d) => { d.groups.find((x) => x.id === g.id).everyoneRev = 2; });
assert.ok(!everyoneOf(group()).includes("stage.request"), "o Comandante desligou depois");
r = await raiseHand(db, U.Ana.id, g.id, st, T); assert.equal(r.error, "forbidden");
await setEveryonePermissions(db, U.Olga.id, g.id, ["chat.send", "chat.attach", "chat.react", "call.connect", "call.speak", "call.video", "stage.request"], T);

// ---------- levantar a mão ----------
r = await raiseHand(db, U.Ana.id, g.id, voice, T); assert.equal(r.error, "not-found", "canal comum não tem palco");
r = await raiseHand(db, "ninguem", g.id, st, T); assert.equal(r.error, "not-found");
r = await raiseHand(db, U.Ana.id, g.id, st, T); assert.ok(r.ok); assert.deepEqual(r.value, { position: 1, changed: true });
r = await raiseHand(db, U.Ana.id, g.id, st, T + 5); assert.deepEqual(r.value, { position: 1, changed: false }, "repetir não duplica");
r = await raiseHand(db, U.Eva.id, g.id, st, T + 10_000); assert.deepEqual(r.value, { position: 2, changed: true });
r = await raiseHand(db, U.Beto.id, g.id, st, T); assert.deepEqual(r.value, { position: 0, changed: false }, "moderador não entra na fila");
r = await raiseHand(db, U.Dora.id, g.id, st, T); assert.equal(r.value.changed, false, "speaker não entra na fila");
r = await raiseHand(db, GUEST.subjectId, g.id, st, T + 20_000); assert.deepEqual(r.value, { position: 3, changed: true }, "convidado também levanta a mão");
assert.deepEqual(group().channels.find((c) => c.id === st).stage.queue.map((e) => e.id), [U.Ana.id, U.Eva.id, GUEST.subjectId]);
r = await lowerHand(db, GUEST.subjectId, g.id, st); assert.deepEqual(r.value, { changed: true });
r = await lowerHand(db, GUEST.subjectId, g.id, st); assert.deepEqual(r.value, { changed: false }, "baixar de novo não é erro");
await setMemberTimeout(db, U.Olga.id, g.id, U.Eva.id, 5 * MIN, null, Date.now());
r = await raiseHand(db, U.Cris.id, g.id, st, T); assert.equal(r.value.changed, false);
await db.update((d) => { d.groups.find((x) => x.id === g.id).timeouts = {}; });
// fila cheia
await db.update((d) => { d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage.queue = Array.from({ length: STAGE_LIMITS.queueMax }, (_, i) => ({ id: `fake${i}`, at: T })); });
r = await raiseHand(db, U.Ana.id, g.id, st, T); assert.equal(r.error, "stage-full");
await db.update((d) => { d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage.queue = [{ id: U.Ana.id, at: T }, { id: U.Eva.id, at: T + 10_000 }]; });

// ---------- visão do palco ----------
const nameOf = (id) => Object.values(U).find((u) => u.id === id)?.username ?? "?";
const view = (u, present = null, now = T + 60_000) => buildStageView(group(), group().channels.find((c) => c.id === st), u.id, present, nameOf, now);
let v = view(U.Ana);
assert.equal(v.topic, "AMA com o time"); assert.equal(v.closed, false); assert.equal(v.myRole, "audience"); assert.equal(v.myHand, true); assert.equal(v.canModerate, false); assert.equal(v.canRequest, true);
assert.deepEqual(v.moderators.sort(), [U.Olga.id, U.Beto.id, U.Cris.id].sort()); assert.deepEqual(v.speakers, [U.Dora.id]);
assert.deepEqual(v.queue.map((q) => q.name), ["Ana", "Eva"]);
v = view(U.Beto); assert.equal(v.myRole, "moderator"); assert.equal(v.canModerate, true); assert.equal(v.canRequest, false); assert.equal(v.myHand, false);
v = view(U.Dora); assert.equal(v.myRole, "speaker"); assert.equal(v.canRequest, false);
assert.equal(buildStageView(group(), group().channels.find((c) => c.id === voice), U.Ana.id, null, nameOf), null);
// quem saiu da sala some da fila (depois da folga)
v = view(U.Beto, new Set([U.Ana.id]), T + 60_000); assert.deepEqual(v.queue.map((q) => q.name), ["Ana"], "Eva não está na sala");
v = view(U.Beto, new Set([U.Ana.id]), T + 10_000 + 5_000); assert.deepEqual(v.queue.map((q) => q.name), ["Ana", "Eva"], "Eva levantou há pouco: folga");
// views completas pelo construtor
const rooms = [{ name: room, participants: [{ identity: `${U.Ana.id}.abc`, name: "Ana", avatar: null, banner: null, frame: null, badge: null }] }];
const views = buildGroupViews([group()], rooms, U.Cris.id, {}, nameOf, true);
const cv = views[0].channels.find((c) => c.id === st);
assert.equal(cv.type, "stage"); assert.equal(cv.stage.myRole, "moderator"); assert.deepEqual(cv.stage.queue.map((q) => q.name), ["Ana", "Eva"]);
assert.equal(views[0].channels.find((c) => c.id === voice).type, "voice"); assert.equal(views[0].channels.find((c) => c.id === voice).stage, null);
assert.ok(views[0].permissions.includes("stage.moderate"));

// ---------- convidar ----------
r = await inviteToStage(db, U.Ana.id, g.id, st, U.Eva.id, T); assert.equal(r.error, "forbidden");
r = await inviteToStage(db, U.Dora.id, g.id, st, U.Eva.id, T); assert.equal(r.error, "forbidden", "speaker não convida");
r = await inviteToStage(db, U.Cris.id, g.id, st, "ninguem", T); assert.equal(r.error, "not-found");
r = await inviteToStage(db, U.Cris.id, g.id, voice, U.Ana.id, T); assert.equal(r.error, "not-found", "canal comum");
await setMemberTimeout(db, U.Olga.id, g.id, U.Eva.id, 5 * MIN, null, Date.now());
r = await inviteToStage(db, U.Cris.id, g.id, st, U.Eva.id, Date.now()); assert.equal(r.error, "cannot-join", "em timeout");
await db.update((d) => { d.groups.find((x) => x.id === g.id).timeouts = {}; });
r = await inviteToStage(db, U.Cris.id, g.id, st, U.Ana.id, T); assert.ok(r.ok); assert.equal(r.value.changed, true);
assert.equal(role(U.Ana), "speaker"); assert.deepEqual(group().channels.find((c) => c.id === st).stage.queue.map((e) => e.id), [U.Eva.id], "saiu da fila");
assert.deepEqual(acc(U.Ana), { connect: true, speak: true, video: true, stageRole: "speaker" });
r = await inviteToStage(db, U.Cris.id, g.id, st, U.Ana.id, T); assert.equal(r.value.changed, false, "convidar de novo não muda nada");
r = await inviteToStage(db, U.Cris.id, g.id, st, U.Beto.id, T); assert.equal(r.value.changed, false, "moderador já fala");
assert.ok(group().audit.some((e) => e.action === "stage.invite" && e.actorId === U.Cris.id && e.targetId === U.Ana.id));
assert.equal(group().audit.filter((e) => e.action === "stage.invite").length, 1, "só o convite que mudou algo entra no registro");

// ---------- sair do palco / tirar do palco ----------
r = await removeFromStage(db, U.Eva.id, g.id, st, U.Ana.id, T); assert.equal(r.error, "forbidden", "plateia não tira ninguém");
r = await removeFromStage(db, U.Cris.id, g.id, st, U.Beto.id, T); assert.equal(r.error, "hierarchy", "moderador de palco não é tirado");
r = await removeFromStage(db, U.Cris.id, g.id, st, "ninguem", T); assert.equal(r.error, "not-found");
r = await removeFromStage(db, U.Beto.id, g.id, st, U.Beto.id, T); assert.equal(r.value.changed, false, "moderador não sai");
r = await removeFromStage(db, U.Ana.id, g.id, st, U.Ana.id, T); assert.ok(r.ok); assert.equal(r.value.changed, true); assert.equal(role(U.Ana), "audience", "saiu sozinha");
assert.ok(!group().audit.some((e) => e.action === "stage.remove"), "sair sozinha não vai para o registro");
await inviteToStage(db, U.Cris.id, g.id, st, U.Ana.id, T);
r = await removeFromStage(db, U.Beto.id, g.id, st, U.Ana.id, T); assert.equal(r.value.changed, true); assert.equal(role(U.Ana), "audience");
assert.ok(group().audit.some((e) => e.action === "stage.remove" && e.actorId === U.Beto.id && e.targetId === U.Ana.id));
r = await removeFromStage(db, U.Beto.id, g.id, st, U.Ana.id, T); assert.equal(r.value.changed, false, "já era plateia");
// quem tem stage.speak: sair "senta" nesta sessão, e convidar de novo volta
assert.equal(role(U.Dora), "speaker");
r = await removeFromStage(db, U.Dora.id, g.id, st, U.Dora.id, T); assert.equal(r.value.changed, true); assert.equal(role(U.Dora), "audience");
assert.deepEqual(group().channels.find((c) => c.id === st).stage.benched, [U.Dora.id]);
r = await raiseHand(db, U.Dora.id, g.id, st, T + 100); assert.equal(r.value.changed, true, "agora precisa levantar a mão");
r = await inviteToStage(db, U.Cris.id, g.id, st, U.Dora.id, T); assert.equal(r.value.changed, true); assert.equal(role(U.Dora), "speaker"); assert.equal(group().channels.find((c) => c.id === st).stage.benched, undefined);
r = await removeFromStage(db, U.Cris.id, g.id, st, U.Dora.id, T); assert.equal(r.value.changed, true); assert.equal(role(U.Dora), "audience", "moderador também senta quem tem stage.speak");

// ---------- tópico e promoção automática ----------
r = await updateStage(db, U.Ana.id, g.id, st, { topic: "x" }, T); assert.equal(r.error, "forbidden");
r = await updateStage(db, U.Cris.id, g.id, voice, { topic: "x" }, T); assert.equal(r.error, "not-found");
r = await updateStage(db, U.Cris.id, g.id, st, { autoPromoteMin: 3 }, T); assert.equal(r.error, "bad-input");
r = await updateStage(db, U.Cris.id, g.id, st, { topic: "Show da Banda X", description: null, autoPromoteMin: 5 }, T); assert.ok(r.ok);
const s1 = group().channels.find((c) => c.id === st).stage; assert.equal(s1.topic, "Show da Banda X"); assert.equal(s1.description, null); assert.equal(s1.autoPromoteMin, 5);
assert.ok(group().audit.some((e) => e.action === "stage.edit"));
r = await updateStage(db, U.Cris.id, g.id, st, { autoPromoteMin: 0 }, T); assert.equal(group().channels.find((c) => c.id === st).stage.autoPromoteMin, undefined);
const editsBefore = group().audit.filter((e) => e.action === "stage.edit").length;
r = await updateStage(db, U.Cris.id, g.id, st, { topic: "Show da Banda X" }, T); assert.equal(group().audit.filter((e) => e.action === "stage.edit").length, editsBefore, "sem mudança não registra");

// ---------- promoção automática ----------
await db.update((d) => { const s = d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage; s.autoPromoteMin = 5; s.queue = [{ id: U.Eva.id, at: T }, { id: U.Dora.id, at: T + 3 * MIN }, { id: "saiu_do_grupo", at: T }]; });
assert.deepEqual(await autoPromoteDue(db, T + 4 * MIN), [], "ainda não deu o tempo (e quem saiu é limpo sem promover)");
assert.deepEqual(group().channels.find((c) => c.id === st).stage.queue.map((e) => e.id), [U.Eva.id, U.Dora.id], "saiu do grupo = sai da fila");
let done = await autoPromoteDue(db, T + 5 * MIN); assert.deepEqual(done, [{ groupId: g.id, channelId: st, subjectIds: [U.Eva.id] }]);
assert.equal(role(U.Eva), "speaker"); assert.equal(role(U.Dora), "audience");
assert.ok(group().audit.some((e) => e.action === "stage.invite" && e.actorId === "stage" && e.targetId === U.Eva.id && /fila: 5 min/.test(e.detail)));
assert.equal(group().audit.at(-1).actorName, "Palco");
assert.deepEqual(await autoPromoteDue(db, T + 5 * MIN), [], "nada além");
done = await autoPromoteDue(db, T + 8 * MIN); assert.equal(done[0].subjectIds[0], U.Dora.id);
// desligado ou fechado = nada
await db.update((d) => { const s = d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage; s.queue = [{ id: U.Ana.id, at: T }]; s.autoPromoteMin = 0; });
assert.deepEqual(await autoPromoteDue(db, T + 99 * MIN), []);
await db.update((d) => { const s = d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage; s.autoPromoteMin = 5; s.closed = true; });
assert.deepEqual(await autoPromoteDue(db, T + 99 * MIN), []); await db.update((d) => { delete d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage.closed; });
lk.syncCalls.length = 0; lk.notified.length = 0;
assert.equal(await runStageAutoPromote(db, T + 99 * MIN), 1, "o agendador aplica no LiveKit");
assert.equal(lk.syncCalls.at(-1).onlySubject, U.Ana.id); assert.deepEqual(lk.syncCalls.at(-1).roomNames, [room]); assert.deepEqual(lk.notified.at(-1), [room, "stage"]);
await db.update((d) => { const s = d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage; s.autoPromoteMin = 0; });

// ---------- fechar e reabrir ----------
await db.update((d) => { const s = d.groups.find((x) => x.id === g.id).channels.find((c) => c.id === st).stage; s.queue = [{ id: U.Eva.id, at: T }]; });
assert.ok(["speaker"].includes(role(U.Eva)) && role(U.Ana) === "speaker");
r = await closeStage(db, U.Ana.id, g.id, st, T); assert.equal(r.error, "forbidden");
r = await closeStage(db, U.Cris.id, g.id, voice, T); assert.equal(r.error, "not-found");
r = await closeStage(db, U.Cris.id, g.id, st, T); assert.deepEqual(r.value, { changed: true });
const s2 = group().channels.find((c) => c.id === st).stage;
assert.equal(s2.closed, true); assert.equal(s2.speakers, undefined); assert.equal(s2.queue, undefined); assert.equal(s2.benched, undefined);
assert.equal(role(U.Ana), "audience"); assert.equal(role(U.Eva), "audience"); assert.equal(role(U.Dora), "audience", "stage.speak também vira plateia com o palco fechado"); assert.equal(role(U.Beto), "moderator", "moderadores seguem");
assert.equal(acc(U.Dora).speak, false); assert.equal(acc(U.Cris).speak, true);
assert.equal((await raiseHand(db, U.Ana.id, g.id, st, T)).error, "stage-closed");
assert.equal((await inviteToStage(db, U.Cris.id, g.id, st, U.Ana.id, T)).error, "stage-closed");
assert.equal(view(U.Ana).canRequest, false); assert.equal(view(U.Ana).closed, true);
r = await closeStage(db, U.Cris.id, g.id, st, T); assert.deepEqual(r.value, { changed: false }, "fechar de novo");
assert.equal(group().audit.filter((e) => e.action === "stage.close").length, 1);
r = await openStage(db, U.Ana.id, g.id, st, T); assert.equal(r.error, "forbidden");
r = await openStage(db, U.Cris.id, g.id, st, T); assert.deepEqual(r.value, { changed: true });
assert.equal(role(U.Dora), "speaker", "reaberto: stage.speak volta a falar"); assert.equal(role(U.Ana), "audience");
r = await openStage(db, U.Cris.id, g.id, st, T); assert.deepEqual(r.value, { changed: false });
assert.ok((await raiseHand(db, U.Ana.id, g.id, st, T)).ok);

// ---------- sessão acaba com a sala vazia ----------
await inviteToStage(db, U.Cris.id, g.id, st, U.Eva.id, T);
assert.equal(role(U.Eva), "speaker");
assert.equal(await resetStageSession(db, g.id, st), true); assert.equal(role(U.Eva), "audience"); assert.equal(group().channels.find((c) => c.id === st).stage.queue, undefined);
assert.equal(await resetStageSession(db, g.id, st), false, "já limpo"); assert.equal(await resetStageSession(db, g.id, voice), false); assert.equal(await resetStageSession(db, "x", st), false);

// ---------- sair da constelação limpa o palco ----------
await raiseHand(db, U.Eva.id, g.id, st, T); await inviteToStage(db, U.Cris.id, g.id, st, U.Ana.id, T);
await leaveGroup(db, U.Eva.id, g.id); await leaveGroup(db, U.Ana.id, g.id);
const s3 = group().channels.find((c) => c.id === st).stage; assert.ok(!(s3.queue ?? []).some((e) => e.id === U.Eva.id)); assert.ok(!(s3.speakers ?? []).includes(U.Ana.id));
await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); for (const u of [U.Ana, U.Eva]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; } });
assert.equal(role(U.Ana), "audience", "quem volta começa na plateia");

// ---------- canal comum e canal de palco: acesso ao vivo ----------
lk.syncCalls.length = 0; lk.notified.length = 0;
await applyGroupCallAccess(db, g.id);
const fn = lk.syncCalls.at(-1).accessFor;
assert.equal(fn(U.Ana.id, room).speak, false, "no palco a plateia não fala"); assert.equal(fn(U.Ana.id, `ch:${voice}`).speak, true, "no canal comum fala");
assert.equal(fn(U.Cris.id, room).speak, true); assert.equal(fn("ninguem", room), null);
lk.syncCalls.length = 0;
await applyStageAccess(db, g.id, st, U.Ana.id);
assert.equal(lk.syncCalls.at(-1).onlySubject, U.Ana.id); assert.deepEqual(lk.notified.at(-1), [room, "stage"]);
await applyStageAccess(db, g.id, "nada"); assert.equal(lk.syncCalls.length, 1, "canal que não existe: nada");

// ---------- rotas do palco ----------
r = await R("POST", "/:groupId/channels/:channelId/hand-raise", A, { channelId: st }); assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(r.body.position >= 1, true);
lk.notified.length = 0;
r = await R("DELETE", "/:groupId/channels/:channelId/hand-raise", A, { channelId: st }); assert.equal(r.statusCode, 200); assert.deepEqual(lk.notified.at(-1), [room, "stage"], "avisa a sala para atualizar");
r = await R("POST", "/:groupId/channels/:channelId/hand-raise", GUEST, { channelId: st }); assert.equal(r.statusCode, 200, "convidado levanta a mão (sem requireAccount)");
r = await R("POST", "/:groupId/channels/:channelId/hand-raise", A, { channelId: voice }); assert.equal(r.statusCode, 404);
r = await R("POST", "/:groupId/channels/:channelId/invite", A, { channelId: st }, { userId: U.Eva.id }); assert.equal(r.statusCode, 403);
r = await R("POST", "/:groupId/channels/:channelId/invite", GUEST, { channelId: st }, { userId: U.Eva.id }); assert.equal(r.statusCode, 403, "convidado não gere o palco");
r = await R("POST", "/:groupId/channels/:channelId/invite", C, { channelId: st }, {}); assert.equal(r.statusCode, 400);
r = await R("POST", "/:groupId/channels/:channelId/invite", C, { channelId: st }, { userId: 5 }); assert.equal(r.statusCode, 400);
lk.syncCalls.length = 0;
r = await R("POST", "/:groupId/channels/:channelId/invite", C, { channelId: st }, { userId: U.Eva.id }); assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(r.body.changed, true);
assert.equal(lk.syncCalls.at(-1).onlySubject, U.Eva.id, "só atualiza o LiveKit de quem mudou"); assert.equal(lk.syncCalls.at(-1).accessFor(U.Eva.id, room).speak, true);
r = await R("DELETE", "/:groupId/channels/:channelId/invite/:userId", A, { channelId: st, userId: U.Eva.id }); assert.equal(r.statusCode, 403, "plateia não tira os outros");
r = await R("DELETE", "/:groupId/channels/:channelId/invite/:userId", C, { channelId: st, userId: U.Beto.id }); assert.equal(r.statusCode, 403, "moderador de palco não é tirado");
r = await R("DELETE", "/:groupId/channels/:channelId/invite/:userId", E, { channelId: st, userId: U.Eva.id }); assert.equal(r.statusCode, 200, "sair do palco"); assert.equal(r.body.changed, true);
assert.equal(lk.syncCalls.at(-1).accessFor(U.Eva.id, room).speak, false);
r = await R("POST", "/:groupId/channels/:channelId/invite", C, { channelId: st }, { userId: U.Eva.id });
lk.syncCalls.length = 0;
r = await R("POST", "/:groupId/channels/:channelId/close", A, { channelId: st }); assert.equal(r.statusCode, 403);
r = await R("POST", "/:groupId/channels/:channelId/close", C, { channelId: st }); assert.equal(r.statusCode, 200); assert.equal(r.body.changed, true);
assert.equal(lk.syncCalls.at(-1).onlySubject, undefined, "fechar atualiza todos"); assert.equal(lk.syncCalls.at(-1).accessFor(U.Eva.id, room).speak, false);
r = await R("POST", "/:groupId/channels/:channelId/hand-raise", A, { channelId: st }); assert.equal(r.statusCode, 409); assert.match(r.body.error, /fechado/);
r = await R("POST", "/:groupId/channels/:channelId/open", A, { channelId: st }); assert.equal(r.statusCode, 403);
r = await R("POST", "/:groupId/channels/:channelId/open", C, { channelId: st }); assert.equal(r.statusCode, 200);
// editar pelo PATCH
r = await R("PATCH", "/:groupId/channels/:channelId", A, { channelId: st }, { topic: "oi" }); assert.equal(r.statusCode, 403);
r = await R("PATCH", "/:groupId/channels/:channelId", C, { channelId: st }, { topic: "x".repeat(81) }); assert.equal(r.statusCode, 400);
r = await R("PATCH", "/:groupId/channels/:channelId", C, { channelId: st }, { autoPromoteMin: 3 }); assert.equal(r.statusCode, 400);
r = await R("PATCH", "/:groupId/channels/:channelId", C, { channelId: st }, { description: 5 }); assert.equal(r.statusCode, 400);
r = await R("PATCH", "/:groupId/channels/:channelId", C, { channelId: voice }, { topic: "oi" }); assert.equal(r.statusCode, 404, "canal comum não tem tópico de palco");
r = await R("PATCH", "/:groupId/channels/:channelId", C, { channelId: st }, { topic: "  Nova  conversa ", description: "Linha 1\nLinha 2", autoPromoteMin: 10 }); assert.equal(r.statusCode, 200, JSON.stringify(r.body));
const s4 = group().channels.find((c) => c.id === st).stage; assert.equal(s4.topic, "Nova conversa"); assert.equal(s4.description, "Linha 1\nLinha 2"); assert.equal(s4.autoPromoteMin, 10);
r = await R("PATCH", "/:groupId/channels/:channelId", C, { channelId: st }, { topic: null }); assert.equal(r.statusCode, 200); assert.equal(group().channels.find((c) => c.id === st).stage.topic, null);
r = await R("PATCH", "/:groupId/channels/:channelId", C, { channelId: st }, { name: "Nome" }); assert.equal(r.statusCode, 403, "renomear continua pedindo channels.edit");
r = await R("PATCH", "/:groupId/channels/:channelId", O, { channelId: st }, { name: "Grande Palco", topic: "Final" }); assert.equal(r.statusCode, 200); assert.equal(r.body.channel.name, "Grande Palco");
// limite de ações
let blocked = 0; step = 0; for (let i = 0; i < 70; i++) { const x = await R("POST", "/:groupId/channels/:channelId/open", C, { channelId: st }); if (x.statusCode === 429) blocked++; }
assert.ok(blocked > 0, "o limite de ações do palco vale"); step = 130_000; await R("GET", "/", C, {}); step = 1_500;

// ---------- token ----------
const T0 = (auth, body) => call(tokenRouter, "POST", "/", { auth, params: {}, body, query: {}, headers: {}, header: () => "" });
lk.tokens.length = 0;
// espera o limite de ações zerar não é preciso: o token não usa o mesmo limitador
r = await T0(A, { channelId: st }); assert.equal(r.statusCode, 200, JSON.stringify(r.body));
assert.equal(r.body.stageRole, "audience"); assert.equal(r.body.canSpeak, false); assert.equal(r.body.canVideo, false); assert.deepEqual(lk.tokens.at(-1).access, { speak: false, video: false });
r = await T0(C, { channelId: st }); assert.equal(r.body.stageRole, "moderator"); assert.equal(r.body.canSpeak, true); assert.deepEqual(lk.tokens.at(-1).access, { speak: true, video: true });
r = await T0(D, { channelId: st }); assert.equal(r.body.stageRole, "speaker");
r = await T0(A, { channelId: voice }); assert.equal(r.statusCode, 200); assert.equal(r.body.stageRole, undefined, "canal comum não tem papel"); assert.equal(r.body.canSpeak, true);
// palco vazio = sessão nova; com gente na sala, os speakers ficam
await inviteToStage(db, U.Cris.id, g.id, st, U.Ana.id, Date.now());
lk.setRooms([{ name: room, participants: [{ identity: `${U.Beto.id}.a1`, name: "Beto" }] }]);
r = await T0(A, { channelId: st }); assert.equal(r.body.stageRole, "speaker", "sala com gente: continua speaker");
lk.setRooms([]);
r = await T0(A, { channelId: st }); assert.equal(r.body.stageRole, "audience", "sala vazia: sessão nova"); assert.equal(lk.tokens.at(-1).access.speak, false);
r = await T0(D, { channelId: st }); assert.equal(r.body.stageRole, "speaker", "stage.speak continua");
// fechado: plateia sem exceção; em timeout: não entra
await closeStage(db, U.Cris.id, g.id, st, Date.now());
r = await T0(D, { channelId: st }); assert.equal(r.body.stageRole, "audience");
await openStage(db, U.Cris.id, g.id, st, Date.now());
await setMemberTimeout(db, U.Olga.id, g.id, U.Ana.id, 5 * MIN, null, Date.now());
r = await T0(A, { channelId: st }); assert.equal(r.statusCode, 403); assert.match(r.body.error, /timeout/);
console.log("routes26 ok");
