// "Chamar para a chamada" (calls/ping.ts + POST /api/groups/:g/channels/:c/ping + announceCallPing).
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
import { checkPing, notePing, resetPingCooldowns, PING_LIMITS } from "../.test-build/calls/ping.js";
import { announceCallPing } from "../.test-build/push/announce.js";
import { getChatHub } from "../.test-build/chat/hub.js";
import { setPresence } from "../.test-build/friends/friends.js";
import { channelRoomName } from "../.test-build/groups/groups.js";
import { MEMBER_DEFAULT } from "../.test-build/groups/roles.js";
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


const room = (...ids) => [{ name: channelRoomName(voiceId), numParticipants: ids.length, participants: ids.map((id) => ({ identity: `${id}.abc`, name: id, avatar: null, banner: null, frame: null, badge: null, sharing: false })) }];
const ping = (auth, target, channelId = voiceId, extra = {}) => G("POST", "/:groupId/channels/:channelId/ping", auth, { params: P({ channelId }), body: { userId: target }, ...extra });
const writes = [];
getChatHub().add({ subjectId: m2.id, res: { write: (t) => void writes.push(t), end() {} } });

// ---- regras (ninguém na chamada ainda)
setRooms([]);
r = await ping(M1, m2.id); assert.equal(r.statusCode, 409, "quem chama precisa estar na chamada"); assert.match(r.body.error, /Entre na chamada/);
setRooms(room(m1.id));
r = await ping(M1, m1.id); assert.equal(r.statusCode, 409, "não chama a si mesmo"); assert.match(r.body.error, /você mesmo/);
r = await ping(M1, "nao-existe"); assert.equal(r.statusCode, 404, "alvo que não é da constelação");
r = await ping(M1, x.id + "zz"); assert.equal(r.statusCode, 404);
for (const bad of [undefined, 5, "", "x".repeat(65), null, {}]) { r = await G("POST", "/:groupId/channels/:channelId/ping", M1, { params: P({ channelId: voiceId }), body: { userId: bad } }); assert.equal(r.statusCode, 400, JSON.stringify(bad)); }
r = await ping(M1, m2.id, "canal-que-nao-existe"); assert.equal(r.statusCode, 404);
const outsider = await mk("Fora");
r = await ping(acct(outsider, "Fora"), m2.id); assert.equal(r.statusCode, 404, "quem não é da constelação não chama");
r = await ping({ kind: "guest", subjectId: "gst_aaaaaaaaaaaaaaaa", displayName: "Visita" }, m2.id); assert.equal(r.statusCode, 403, "convidado não chama");
// canal só de texto não tem chamada
r = await create(O, { name: "so-texto", type: "text" }); const textId = r.body.channel.id;
r = await ping(M1, m2.id, textId); assert.equal(r.statusCode, 400);

// ---- entrega ao vivo (Milo está com o app aberto)
const t0 = Date.now();
r = await ping(M1, m2.id); assert.equal(r.statusCode, 200); assert.deepEqual(r.body, { ok: true, delivered: "live" });
assert.equal(writes.length, 1);
assert.ok(writes[0].startsWith("event: call-ping\n"));
const sent = JSON.parse(writes[0].split("data: ")[1]);
assert.equal(sent.fromName, "Mara"); assert.equal(sent.channelId, voiceId); assert.equal(sent.groupId, gid); assert.equal(sent.groupName, "Nave"); assert.equal(sent.fromId, m1.id);
assert.equal(JSON.stringify(sent).includes("senha"), false);
// intervalo de 1 minuto por par
r = await ping(M1, m2.id); assert.equal(r.statusCode, 429); assert.match(r.body.error, /acabou de chamar/); assert.equal(writes.length, 1, "o segundo não sai");
r = await ping(M1, x.id); assert.equal(r.statusCode, 200, "outra pessoa pode"); assert.equal(r.body.delivered, "none", "Xico está sem app aberto e sem aparelho");
assert.equal(checkPing(db, room(m1.id), m1.id, gid, voiceId, m2.id, t0 + PING_LIMITS.pairCooldownMs - 1).ok, false, "ainda no intervalo");
assert.equal(checkPing(db, room(m1.id), m1.id, gid, voiceId, m2.id, t0 + PING_LIMITS.pairCooldownMs + 5000).ok, true, "passou o intervalo");
assert.equal(checkPing(db, room(m1.id), m2.id, gid, voiceId, m1.id, t0).ok, false, "Milo não está na chamada: não chama Mara");
// já está na chamada
setRooms(room(m1.id, m2.id)); resetPingCooldowns();
r = await ping(M1, m2.id); assert.equal(r.statusCode, 409); assert.match(r.body.error, /já está/);
setRooms(room(m1.id)); // volta ao normal

// ---- apelido da constelação vale no nome de quem chama (Olga chama; o limite de 10 por minuto é por pessoa)
r = await G("PUT", "/:groupId/nickname", O, { params: P(), body: { nickname: "Capitã" } }); assert.equal(r.statusCode, 200);
resetPingCooldowns(); writes.length = 0; setRooms(room(o.id));
r = await ping(O, m2.id); assert.equal(r.statusCode, 200);
assert.equal(JSON.parse(writes[0].split("data: ")[1]).fromName, "Capitã");

// ---- permissões e timeout (agora é Xico quem chama: o limite de 10 por minuto é por pessoa)
resetPingCooldowns(); setRooms(room(x.id)); writes.length = 0;
group().everyonePermissions = MEMBER_DEFAULT.filter((p) => p !== "call.connect");
r = await ping(X, m2.id); assert.equal(r.statusCode, 403, "quem não pode entrar em chamada não chama");
delete group().everyonePermissions;
group().timeouts = { [m2.id]: { until: Date.now() + 60_000, by: o.id, at: Date.now(), reason: null } };
r = await ping(X, m2.id); assert.equal(r.statusCode, 409, "quem está em timeout não pode entrar, então não é chamado"); assert.match(r.body.error, /não pode entrar/);
delete group().timeouts;

// ---- bloqueio é silencioso: sai "ok", nada é entregue e o intervalo vale igual (não dá para descobrir o bloqueio)
db.get().blocks.push({ blockerId: m2.id, blockedId: x.id, createdAt: 1 });
r = await ping(X, m2.id); assert.equal(r.statusCode, 200); assert.equal(r.body.delivered, "none"); assert.equal(writes.length, 0);
r = await ping(X, m2.id); assert.equal(r.statusCode, 429, "mesmo intervalo de quem não está bloqueado");
db.get().blocks.length = 0;

// ---- com o app fechado: aviso por push (aparelho nativo de mentira), respeitando Não perturbar, Horário silencioso e "Nada"
getChatHub().closeAll();
const mu = db.get().users.find((u) => u.id === m2.id); mu.nativePush = [{ kind: "fcm", token: "t".repeat(40), createdAt: 1 }];
const pushes = []; let now = Date.UTC(2026, 11, 31, 15, 0); // 12:00 em Brasília
const ov = { sendNative: async (_d, p) => (pushes.push(p), "ok"), now: () => now };
const target = { groupId: gid, groupName: "Nave", channelId: voiceId, channelName: group().channels[0].name, fromId: m1.id, fromName: "Mara", targetId: m2.id, silenced: false };
assert.equal(await announceCallPing(target, ov), "push"); assert.equal(pushes.length, 1);
assert.equal(pushes[0].title, "📞 Mara te chamou"); assert.match(pushes[0].body, /^Entre em #.+ · Nave$/); assert.equal(pushes[0].channelId, voiceId);
await setPresence(db, m2.id, "dnd", undefined, now); assert.equal(await announceCallPing(target, ov), "none", "Não perturbar"); await setPresence(db, m2.id, "online", undefined, now);
mu.notify = { dm: "all", groups: {}, channels: {}, quiet: { from: 11 * 60, to: 13 * 60 } }; assert.equal(await announceCallPing(target, ov), "none", "Horário silencioso");
mu.notify.quiet = { from: 13 * 60, to: 14 * 60 }; assert.equal(await announceCallPing(target, ov), "push", "fora da faixa");
mu.notify.groups[gid] = "none"; assert.equal(await announceCallPing(target, ov), "none", "constelação em Nada");
delete mu.notify.groups[gid]; mu.notify.channels[voiceId] = "none"; assert.equal(await announceCallPing(target, ov), "none", "canal em Nada");
mu.notify.channels = {}; mu.notify.channels[voiceId] = "mentions"; assert.equal(await announceCallPing(target, ov), "push", "só menções ainda recebe chamado (é um chamado para você)");
assert.equal(await announceCallPing({ ...target, silenced: true }, ov), "none", "bloqueado nunca entrega");
mu.nativePush = []; assert.equal(await announceCallPing(target, ov), "none", "sem aparelho inscrito");

// ---- ritmo: 10 chamados por minuto por pessoa
resetPingCooldowns(); getChatHub().closeAll(); setRooms(room(o.id));
let last; for (let i = 0; i < 14; i++) { resetPingCooldowns(); last = await ping(O, i % 2 ? x.id : m2.id); }
assert.equal(last.statusCode, 429); assert.match(last.body.error, /demais/);
console.log("routes57 ok");
