import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { createSession, findSession } from "../.test-build/auth/sessions.js";
import { createAuthRouter } from "../.test-build/routes/auth.js";
import { createAccountRouter } from "../.test-build/routes/account.js";
import { friendsRouter } from "../.test-build/routes/friends.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, toMessageView } from "../.test-build/chat/chat.js";
import { acceptRequest, sendRequest, FRIEND_LIMITS } from "../.test-build/friends/friends.js";
import { createGroup, leaveGroup } from "../.test-build/groups/groups.js";
import { createInvite, joinWithInvite } from "../.test-build/groups/invites.js";
import { setNickname, nameInRoom, parseNickname } from "../.test-build/groups/nicknames.js";
import { listMembers } from "../.test-build/groups/members.js";
import { buildGroupViews } from "../.test-build/groups/view.js";
import { nameUpdates, setRooms } from "../.test-build/services/livekit.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e13r-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
let T = Date.UTC(2026, 11, 21, 12, 0, 0);
const HOUR = 3_600_000;
const deps = { db, mailer: { kind: "log", async send() {} }, sms: { kind: "log", async send() {} }, secret: "segredo", now: () => T };

async function call(router, method, p, req) {
  const route = router.routes.find((r) => r.method === method && r.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const PASS = "senha-bem-longa-1";
const authOf = (u, token) => ({ kind: "user", subjectId: u.id, displayName: u.username, token });

// ============ 1. sem código de acesso: cadastro e convidado abertos; regras novas de nome e senha ============
const authRouter = createAuthRouter();
let r = await call(authRouter, "POST", "/register", { ip: "1.1.1.1", body: { username: "Luna", password: PASS }, header: () => "" });
assert.equal(r.statusCode, 201, JSON.stringify(r.body));
r = await call(authRouter, "POST", "/register", { ip: "1.1.1.2", body: { username: "Ana", password: PASS }, header: () => "" });
assert.equal(r.statusCode, 400); assert.match(r.body.error, /4 a 24/);
r = await call(authRouter, "POST", "/register", { ip: "1.1.1.3", body: { username: "Pedro", password: "somente-letras" }, header: () => "" });
assert.equal(r.statusCode, 400); assert.match(r.body.error, /pelo menos 1 número/);
r = await call(authRouter, "POST", "/register", { ip: "1.1.1.4", body: { username: "Pedro", password: "curta1" }, header: () => "" });
assert.equal(r.statusCode, 400); assert.match(r.body.error, /8 a 128/);
r = await call(authRouter, "POST", "/guest", { ip: "1.1.1.5", body: { displayName: "Visita" }, header: () => "" });
assert.equal(r.statusCode, 201, "convidado entra sem código: " + JSON.stringify(r.body));
// conta antiga com 3 letras continua entrando
await registerUser(db, "Ana", PASS);
r = await call(authRouter, "POST", "/login", { ip: "1.1.1.6", body: { username: "Ana", password: PASS } });
assert.equal(r.statusCode, 200, "conta de 3 letras ainda entra");

// ============ 2. trocar o nome: 72 h, senha, nome livre ============
const account = createAccountRouter(deps);
const luna = db.get().users.find((u) => u.usernameKey === "luna");
const lunaSession = await createSession(db, { kind: "user", subjectId: luna.id, displayName: luna.username }, 100 * HOUR, T);
const L = authOf(luna, lunaSession.token);
const bruno = await registerUser(db, "Bruno", PASS);
const rename = (username, password = PASS, ip = "2.2.2.2") => call(account, "POST", "/username", { auth: L, ip, body: { username, password } });
r = await call(account, "GET", "/", { auth: L }); assert.equal(r.body.nameChangedAt, null); assert.equal(r.body.nameChangeAvailableAt, null);
r = await rename("abc"); assert.equal(r.statusCode, 400, "mínimo de 4"); assert.match(r.body.error, /4 a 24/);
r = await rename("nome inválido!"); assert.equal(r.statusCode, 400);
r = await rename("Luna"); assert.equal(r.statusCode, 400, "mesmo nome"); 
r = await rename("Bruno"); assert.equal(r.statusCode, 409, "nome em uso"); assert.match(r.body.error, /em uso/);
r = await rename("Estrela", "senha-errada-9"); assert.equal(r.statusCode, 403, "senha errada = 403, nunca 401"); assert.equal(db.get().users.find((u) => u.id === luna.id).username, "Luna");
r = await rename("Estrela"); assert.equal(r.statusCode, 200, JSON.stringify(r.body));
assert.equal(r.body.username, "Estrela"); assert.equal(r.body.nameChangedAt, T); assert.equal(r.body.nameChangeAvailableAt, T + 72 * HOUR);
const rec = db.get().users.find((u) => u.id === luna.id);
assert.equal(rec.username, "Estrela"); assert.equal(rec.usernameKey, "estrela"); assert.equal(rec.nameChangedAt, T);
assert.equal(findSession(db, lunaSession.token, T).displayName, "Estrela", "a sessão passa a ter o nome novo");
assert.equal(nameUpdates.at(-1)[0], luna.id, "chamadas em andamento são atualizadas");
// o nome antigo fica livre e o novo entra com ele
r = await call(authRouter, "POST", "/login", { ip: "2.2.2.9", body: { username: "estrela", password: PASS } }); assert.equal(r.statusCode, 200);
// dentro das 72 h: 429 com a data
T += 71 * HOUR;
r = await rename("Cometa"); assert.equal(r.statusCode, 429); assert.match(r.body.error, /3 dias/); assert.match(r.body.error, /\d{2}\/\d{2}\/\d{4}/);
r = await call(account, "GET", "/", { auth: L }); assert.equal(r.body.nameChangeAvailableAt, rec.nameChangedAt + 72 * HOUR);
T += 1 * HOUR + 1;
r = await rename("Cometa"); assert.equal(r.statusCode, 200, "depois de 72 h troca de novo");
r = await call(account, "GET", "/", { auth: L }); assert.equal(r.body.username, "Cometa");
// senha nova: 8+ e um número
const pw = (newPassword, ip = "2.2.2.3") => call(account, "POST", "/password", { auth: L, ip, body: { currentPassword: PASS, newPassword, confirmPassword: newPassword } });
r = await pw("somente-letras"); assert.equal(r.statusCode, 400); assert.match(r.body.error, /pelo menos 1 número/);
r = await pw("a1b2c3"); assert.equal(r.statusCode, 400); assert.match(r.body.error, /8 a 128/);

// ============ 3. limite de 100 amigos ============
const hero = await registerUser(db, "Heroi", PASS);
const people = [];
for (let i = 0; i < FRIEND_LIMITS.friends + 3; i++) people.push(await registerUser(db, `Amigo${String(i).padStart(3, "0")}`, PASS));
const pair = (x, y) => (x < y ? [x, y] : [y, x]);
await db.update((d) => {
  for (const p of people.slice(0, FRIEND_LIMITS.friends)) { const [a, b] = pair(hero.id, p.id); d.friendships.push({ a, b, requesterId: p.id, status: "accepted", createdAt: T, acceptedAt: T }); }
});
const extra1 = people[100], extra2 = people[101], extra3 = people[102];
assert.equal(FRIEND_LIMITS.friends, 100);
// herói (100) tenta adicionar: friends-full; outra pessoa tenta adicionar o herói: target-full
let res = await sendRequest(db, hero.id, extra1.id); assert.deepEqual([res.ok, res.error], [false, "friends-full"]);
res = await sendRequest(db, extra1.id, hero.id); assert.deepEqual([res.ok, res.error], [false, "target-full"]);
const H = { kind: "user", subjectId: hero.id, displayName: "Heroi" };
const E1 = { kind: "user", subjectId: extra1.id, displayName: "Amigo100" };
r = await call(friendsRouter, "POST", "/requests", { auth: H, body: { username: "Amigo100" } });
assert.equal(r.statusCode, 409); assert.match(r.body.error, /limite de 100 amigos/);
r = await call(friendsRouter, "POST", "/requests", { auth: E1, body: { username: "Heroi" } });
assert.equal(r.statusCode, 409); assert.match(r.body.error, /Essa pessoa já chegou ao limite de 100 amigos/);
// um pedido que já estava pendente não pode ser aceito nem virar amizade automática
await db.update((d) => { const [a, b] = pair(hero.id, extra2.id); d.friendships.push({ a, b, requesterId: extra2.id, status: "pending", createdAt: T }); });
res = await acceptRequest(db, hero.id, extra2.id); assert.deepEqual([res.ok, res.error], [false, "friends-full"]);
res = await sendRequest(db, hero.id, extra2.id); assert.deepEqual([res.ok, res.error], [false, "friends-full"], "aceitar pelo caminho 'pedir de volta' também respeita");
r = await call(friendsRouter, "POST", "/:userId/accept", { auth: H, params: { userId: extra2.id } });
assert.equal(r.statusCode, 409);
// quem está em 99 consegue; aceitar o 100º ainda vale
await db.update((d) => { d.friendships = d.friendships.filter((f) => !(f.status === "accepted" && (f.a === hero.id || f.b === hero.id) && (f.a === people[0].id || f.b === people[0].id))); });
res = await acceptRequest(db, hero.id, extra2.id); assert.equal(res.ok, true, "com 99 amigos dá para aceitar o 100º");
res = await sendRequest(db, extra3.id, hero.id); assert.deepEqual([res.ok, res.error], [false, "target-full"]);
const view = await call(friendsRouter, "GET", "/", { auth: H });
assert.equal(view.body.friendLimit, 100); assert.equal(view.body.friends.length, 100);

// ============ 4. apelido por constelação ============
const [ana, bia, caio] = [await registerUser(db, "Anabela", PASS), await registerUser(db, "Beatriz", PASS), await registerUser(db, "Caetano", PASS)];
const [A, B, C] = [ana, bia, caio].map((u) => authOf(u, "t"));
const g1 = (await createGroup(db, ana.id, "Nave Um")).value; const g2 = (await createGroup(db, ana.id, "Nave Dois")).value;
const gid1 = g1.id ?? db.get().groups[0].id, gid2 = g2.id ?? db.get().groups[1].id;
const groupRecs = db.get().groups; const G1 = groupRecs.find((g) => g.id === gid1), G2 = groupRecs.find((g) => g.id === gid2);
for (const g of [G1, G2]) for (const u of [bia, caio]) { const inv = await createInvite(db, ana.id, g.id, { ttlMs: null, maxUses: null }); assert.ok(inv.ok, JSON.stringify(inv)); const code = inv.value.code; const j = await joinWithInvite(db, u.id, code); assert.ok(j.ok, JSON.stringify(j)); }
const ch1 = G1.channels[0], ch2 = G2.channels[0];
const nick = (auth, groupId, nickname) => call(groupsRouter, "PUT", "/:groupId/nickname", { auth, params: { groupId }, body: { nickname } });
r = await nick(B, gid1, "Bia do Mal"); assert.equal(r.statusCode, 200); assert.equal(r.body.nickname, "Bia do Mal");
assert.equal(db.get().groups.find((g) => g.id === gid1).nicknames[bia.id], "Bia do Mal");
assert.equal(db.get().groups.find((g) => g.id === gid2).nicknames?.[bia.id], undefined, "outra constelação não muda");
assert.equal(db.get().users.find((u) => u.id === bia.id).username, "Beatriz", "o nome da conta não muda");
r = await nick(B, gid1, "  x  "); assert.equal(r.statusCode, 200); assert.equal(r.body.nickname, "x");
r = await nick(B, gid1, "y".repeat(25)); assert.equal(r.statusCode, 400, "máximo de 24");
r = await nick(B, gid1, 42); assert.equal(r.statusCode, 400);
r = await nick(B, gid1, "Bia do Mal"); assert.equal(r.statusCode, 200);
// quem não é membro: 404; convidado: 403
const stranger = await registerUser(db, "Estranho", PASS);
r = await nick(authOf(stranger, "t"), gid1, "Oi!"); assert.equal(r.statusCode, 404);
r = await nick({ kind: "guest", subjectId: "gst_" + "ab".repeat(8), displayName: "Vi" }, gid1, "Oi!"); assert.equal(r.statusCode, 403);
// outras pessoas e outras constelações
r = await nick(C, gid2, "Cae"); assert.equal(r.statusCode, 200);
// membros: o nome mostrado é o apelido, com o nome da conta ao lado (realName)
const noRooms = { rooms: [], isOnline: () => false };
let members = listMembers(db, ana.id, G1.id, noRooms).value; const mem = (list, id) => list.find((m) => m.id === id);
assert.equal(mem(members, bia.id).name, "Bia do Mal"); assert.equal(mem(members, bia.id).realName, "Beatriz");
assert.equal(mem(members, caio.id).name, "Caetano"); assert.equal(mem(members, caio.id).realName, null);
members = listMembers(db, ana.id, G2.id, noRooms).value; assert.equal(mem(members, caio.id).name, "Cae"); assert.equal(mem(members, caio.id).realName, "Caetano");
assert.equal(mem(members, bia.id).name, "Beatriz");
// quem manda o apelido vê o próprio (GroupView.nickname); presença usa o apelido
setRooms([{ name: "ch:" + ch1.id, numParticipants: 1, participants: [{ identity: bia.id + ".abc", name: "Beatriz", metadata: "" }] }]);
const views = await buildGroupViews(db.get().groups, [{ name: "ch:" + ch1.id, numParticipants: 1, participants: [{ identity: bia.id + ".abc", name: "Beatriz", metadata: "" }] }], bia.id);
assert.equal(views.find((v) => v.id === gid1).nickname, "Bia do Mal"); assert.equal(views.find((v) => v.id === gid2).nickname, null);
const inCall = views.find((v) => v.id === gid1).channels.find((c) => c.id === ch1.id).participants[0];
assert.equal(inCall.name, "Bia do Mal", "na chamada aparece o apelido daquela constelação");
// sala de canal usa o apelido; sala rápida e DM usam o nome da conta
assert.equal(nameInRoom(db, bia.id, "ch:" + ch1.id, "Beatriz"), "Bia do Mal"); assert.equal(nameInRoom(db, bia.id, "ch:" + ch2.id, "Beatriz"), "Beatriz"); assert.equal(nameInRoom(db, bia.id, "geral", "Beatriz"), "Beatriz");
// chat: o autor aparece com o apelido no canal da constelação; mudar o apelido vale também para mensagens antigas
const posted = await postMessage(db, ms, { subjectId: bia.id, displayName: "Beatriz", kind: "user" }, ch1.id, "Olá, nave!");
assert.ok(posted.ok, JSON.stringify(posted)); assert.equal(posted.value.message.authorName, "Bia do Mal");
const posted2 = await postMessage(db, ms, { subjectId: bia.id, displayName: "Beatriz", kind: "user" }, ch2.id, "Olá, outra!");
assert.equal(posted2.value.message.authorName, "Beatriz");
await setNickname(db, bia.id, gid1, "Beta");
const stored = (await ms.list(ch1.id, { limit: 10 })).messages?.[0] ?? (await ms.list(ch1.id, { limit: 10 }))[0];
assert.equal(toMessageView(db, stored).authorName, "Beta");
// tirar o apelido (null ou vazio) volta ao nome da conta
r = await nick(B, gid1, ""); assert.equal(r.statusCode, 200); assert.equal(r.body.nickname, null);
assert.equal(db.get().groups.find((g) => g.id === gid1).nicknames[bia.id], undefined);
assert.equal(parseNickname("   "), null); assert.equal(parseNickname(null), null); assert.equal(parseNickname(5), undefined);
// sair da constelação apaga o apelido; quem volta começa sem ele
await setNickname(db, caio.id, gid1, "Cae1"); await leaveGroup(db, caio.id, gid1);
assert.equal(db.get().groups.find((g) => g.id === gid1).nicknames?.[caio.id], undefined);
console.log("sem código de acesso, nome e senha, 100 amigos e apelidos: ok");
process.exit(0);
