import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { invitesRouter } from "../.test-build/routes/invites.js";
import { tokenRouter } from "../.test-build/routes/token.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, postSticker, reactToMessage, accessFor } from "../.test-build/chat/chat.js";
import { mentionsIn, mentionTagsIn } from "../.test-build/chat/mentions.js";
import { sendRequest, acceptRequest } from "../.test-build/friends/friends.js";
import { tokens, syncs } from "../.test-build/services/livekit.js";
import { callAccessOf, applyGroupCallAccess } from "../.test-build/services/groupAccess.js";
import { standingOf, ASSIGNABLE_PERMISSIONS, MEMBER_DEFAULT, PERMISSIONS, can, outranks } from "../.test-build/groups/roles.js";
import { toMessageView } from "../.test-build/chat/chat.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e21-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, m2, u, v, w] = [await mk("Olga"), await mk("Mara"), await mk("Milo"), await mk("Ugo"), await mk("Vera"), await mk("Wilma")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, M2, U, V, W] = [acct(o, "Olga"), acct(m1, "Mara"), acct(m2, "Milo"), acct(u, "Ugo"), acct(v, "Vera"), acct(w, "Wilma")];
const GID = "gst_" + "ab".repeat(8);
const GUEST = { kind: "guest", subjectId: GID, displayName: "Visitante" };
await db.update((d) => d.sessions.push({ tokenHash: "h", kind: "guest", subjectId: GID, displayName: "Visitante", createdAt: Date.now(), expiresAt: Date.now() + 1e9 }));

async function call(router, m, p, req, skipSession = false) {
  let route = router.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p} existe`);
  if (skipSession) route = { ...route, handlers: route.handlers.slice(1) };
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const G = (m, p, auth, extra = {}) => call(groupsRouter, m, p, { auth, body: {}, params: {}, query: {}, header: () => "", ...extra });

let r = await G("POST", "/", O, { body: { name: "Nave" } }); const gid = r.body.group.id;
const ch1 = r.body.group.channels[0].id;
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} }); const code = r.body.invite.code;
for (const who of [M1, M2, U, V, W, GUEST]) { const j = await call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true); assert.equal(j.statusCode, 200); }
await G("PUT", "/:groupId/members/:userId/role", O, { params: { groupId: gid, userId: m1.id }, body: { role: "moderator" } }); // Mara = Oficial
const P = { groupId: gid };
const group = () => db.get().groups.find((g) => g.id === gid);
const view = async (who) => (await G("GET", "/", who)).body.groups.find((g) => g.id === gid);

// ---------- criar cargo: validação e quem pode ----------
const create = (who, body) => G("POST", "/:groupId/roles", who, { params: P, body });
r = await create(M1, { name: "Rei" }); assert.equal(r.statusCode, 403, "Oficial não cria cargos");
r = await create(U, { name: "Rei" }); assert.equal(r.statusCode, 403, "Tripulante não cria cargos");
for (const bad of [{}, { name: "" }, { name: "todos" }, { name: "Everyone" }, { name: "a@b" }, { name: "x".repeat(25) }, { name: "Rei", color: "#ff0000" }, { name: "Rei", color: "vermelho" }, { name: "Rei", icon: "abc" }, { name: "Rei", icon: "<b>" }, { name: "Rei", hoist: "sim" }, { name: "Rei", permissions: ["roles.manage"] }, { name: "Rei", permissions: ["owner.transfer"] }, { name: "Rei", permissions: ["group.delete"] }, { name: "Rei", permissions: ["group.edit"] }, { name: "Rei", permissions: ["members.manage"] }, { name: "Rei", permissions: ["nada"] }, { name: "Rei", permissions: "chat.send" }]) {
  r = await create(O, bad); assert.equal(r.statusCode, 400, JSON.stringify(bad));
}
assert.equal((group().roles ?? []).length, 0, "nada foi criado nos pedidos ruins");
r = await create(O, { name: "Rei", color: "amber", icon: "👑", hoist: true, mentionable: false, permissions: ["members.kick", "chat.mention-all", "members.kick"] });
assert.equal(r.statusCode, 201); const rei = r.body.role;
assert.deepEqual([rei.name, rei.color, rei.icon, rei.hoist, rei.mentionable, rei.permissions], ["Rei", "amber", "👑", true, false, ["members.kick", "chat.mention-all"]]);
r = await create(O, { name: "  rei  " }); assert.equal(r.statusCode, 409, "nome repetido (sem ligar para maiúsculas)");
r = await create(O, { name: "Plug", permissions: ["channels.edit"] }); const plug = r.body.role;
r = await create(O, { name: "Seven", mentionable: true }); const seven = r.body.role;
r = await create(O, { name: "Mudo", permissions: [] }); const mudo = r.body.role;
assert.deepEqual(group().roles.map((x) => x.name), ["Rei", "Plug", "Seven", "Mudo"], "criados do mais alto ao mais baixo, no fim da lista");

// ---------- editar ----------
r = await G("PATCH", "/:groupId/roles/:roleId", M1, { params: { ...P, roleId: rei.id }, body: { name: "Rei2" } }); assert.equal(r.statusCode, 403);
r = await G("PATCH", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: rei.id }, body: { name: "plug" } }); assert.equal(r.statusCode, 409);
r = await G("PATCH", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: "rol_x" }, body: { name: "Ok" } }); assert.equal(r.statusCode, 404);
r = await G("PATCH", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: seven.id }, body: { color: "teal", icon: "🍀", mentionable: false } });
assert.equal(r.statusCode, 200); assert.deepEqual([r.body.role.color, r.body.role.icon, r.body.role.mentionable, r.body.role.name], ["teal", "🍀", false, "Seven"], "só os campos mandados mudam");
r = await G("PATCH", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: seven.id }, body: { color: null, icon: null, mentionable: true } });
assert.deepEqual([r.body.role.color, r.body.role.icon], [null, null]);

// ---------- dar cargos ----------
const setRoles = (who, target, roleIds) => G("PUT", "/:groupId/members/:userId/roles", who, { params: { ...P, userId: target }, body: { roleIds } });
r = await setRoles(M1, u.id, [rei.id]); assert.equal(r.statusCode, 403, "Oficial não dá cargos");
r = await setRoles(O, GID, [rei.id]); assert.equal(r.statusCode, 409, "convidado não tem cargo");
r = await setRoles(O, "usr_naoexiste", [rei.id]); assert.equal(r.statusCode, 404);
r = await setRoles(O, u.id, ["rol_x"]); assert.equal(r.statusCode, 404, "cargo que não existe");
r = await setRoles(O, u.id, "rei"); assert.equal(r.statusCode, 400);
r = await setRoles(O, u.id, [mudo.id, rei.id]); assert.equal(r.statusCode, 200); assert.deepEqual(r.body.roleIds, [rei.id, mudo.id], "guarda na ordem da hierarquia");
r = await setRoles(O, v.id, [plug.id]); assert.equal(r.statusCode, 200);
r = await setRoles(O, w.id, [rei.id]); assert.equal(r.statusCode, 200);
r = await setRoles(O, m2.id, [seven.id]); assert.equal(r.statusCode, 200);

// ---------- o que o app recebe ----------
let vw = await view(U);
assert.deepEqual(vw.roles.map((x) => x.name), ["Rei", "Plug", "Seven", "Mudo"]); assert.deepEqual(vw.roleHolders[u.id], [rei.id, mudo.id]);
assert.deepEqual(vw.everyone, [...MEMBER_DEFAULT]);
assert.ok(vw.permissions.includes("members.kick") && vw.permissions.includes("chat.mention-all"), "Ugo soma as permissões do Rei");
assert.equal(vw.role, "member", "o nível continua Tripulante");
vw = await view(V); assert.ok(vw.permissions.includes("channels.edit") && !vw.permissions.includes("members.kick"));
vw = await view(O); assert.equal(vw.permissions.length, PERMISSIONS.length);
// membros
r = await G("GET", "/:groupId/members", O, { params: P }); const byId = Object.fromEntries(r.body.members.map((m) => [m.id, m]));
assert.deepEqual(byId[u.id].roleIds, [rei.id, mudo.id]); assert.equal(byId[u.id].canSetRoles, true);
assert.equal(byId[m1.id].role, "moderator");
const order = r.body.members.map((m) => m.id);
assert.ok(order.indexOf(o.id) < order.indexOf(m1.id) && order.indexOf(m1.id) < order.indexOf(u.id) && order.indexOf(u.id) < order.indexOf(v.id) && order.indexOf(v.id) < order.indexOf(m2.id), "lista: Comandante, Oficial, cargos na ordem, resto");
r = await G("GET", "/:groupId/members", M1, { params: P }); assert.equal(r.body.members.find((m) => m.id === u.id).canSetRoles, false, "só o Comandante muda cargos");

// ---------- hierarquia ----------
const st = (id) => standingOf(group(), id);
assert.ok(outranks(st(o.id), st(m1.id)) && outranks(st(m1.id), st(u.id)) && outranks(st(u.id), st(v.id)) && outranks(st(v.id), st(m2.id)));
assert.ok(outranks(st(m2.id), st(GID)), "cargo acima de convidado");
assert.equal(outranks(st(u.id), st(w.id)), false, "mesmo cargo: ninguém manda no outro");
// Ugo (Rei, tem members.kick) expulsa quem está abaixo, nunca igual nem acima
r = await G("DELETE", "/:groupId/members/:userId", U, { params: { ...P, userId: w.id } }); assert.equal(r.statusCode, 403, "Wilma é Rei também");
r = await G("DELETE", "/:groupId/members/:userId", U, { params: { ...P, userId: m1.id } }); assert.equal(r.statusCode, 403, "Oficial está acima");
r = await G("DELETE", "/:groupId/members/:userId", V, { params: { ...P, userId: m2.id } }); assert.equal(r.statusCode, 403, "Plug não tem members.kick");
// reordenar: Plug sobe para o topo
r = await G("PUT", "/:groupId/roles-order", M1, { params: P, body: { ids: [plug.id, rei.id, seven.id, mudo.id] } }); assert.equal(r.statusCode, 403);
for (const bad of [[], [rei.id], [rei.id, rei.id, seven.id, mudo.id], [rei.id, plug.id, seven.id, "rol_x"], "x", null]) { r = await G("PUT", "/:groupId/roles-order", O, { params: P, body: { ids: bad } }); assert.equal(r.statusCode, 400, JSON.stringify(bad)); }
r = await G("PUT", "/:groupId/roles-order", O, { params: P, body: { ids: [plug.id, rei.id, seven.id, mudo.id] } }); assert.equal(r.statusCode, 200); assert.deepEqual(r.body.roles.map((x) => x.name), ["Plug", "Rei", "Seven", "Mudo"]);
assert.ok(outranks(st(v.id), st(u.id)), "depois de reordenar, Vera (Plug) está acima de Ugo (Rei)");
r = await G("DELETE", "/:groupId/members/:userId", V, { params: { ...P, userId: u.id } }); assert.equal(r.statusCode, 403, "Vera ainda não tem members.kick");
// Ugo (Rei, kick) agora expulsa Milo (Seven, abaixo) mas continua sem poder sobre Vera
r = await G("DELETE", "/:groupId/members/:userId", U, { params: { ...P, userId: v.id } }); assert.equal(r.statusCode, 403);
// volta a ordem original
await G("PUT", "/:groupId/roles-order", O, { params: P, body: { ids: [rei.id, plug.id, seven.id, mudo.id] } });

// ---------- permissões de chat ----------
const chat = (who) => ({ subjectId: who.subjectId, displayName: who.displayName });
const okSend = async (who, text) => (await postMessage(db, ms, chat(who), ch1, text)).ok;
assert.equal(await okSend(V, "oi"), true);
r = await G("PUT", "/:groupId/everyone", M1, { params: P, body: { permissions: [] } }); assert.equal(r.statusCode, 403);
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: ["roles.manage"] } }); assert.equal(r.statusCode, 400);
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: ["chat.react", "call.connect"] } }); assert.equal(r.statusCode, 200); assert.deepEqual(r.body.permissions, ["chat.react", "call.connect"]);
assert.ok(syncs.length > 0, "mudar o que todos podem aplica na chamada ao vivo");
assert.equal(await okSend(V, "oi"), false, "sem chat.send ninguém escreve");
let res = await postMessage(db, ms, chat(V), ch1, "oi"); assert.equal(res.error, "no-permission");
assert.equal((await postSticker(db, ms, chat(V), ch1, "x")).error, "no-permission");
assert.equal(await okSend(M1, "sou oficial"), true, "o Oficial sempre pode escrever");
assert.equal(await okSend(O, "sou comandante"), true);
assert.equal(await okSend(GUEST_ACTOR(), "convidado"), false, "convidado também segue o que todos podem");
function GUEST_ACTOR() { return { subjectId: GID, displayName: "Visitante" }; }
// um cargo que soma chat.send
r = await G("PATCH", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: plug.id }, body: { permissions: ["channels.edit", "chat.send"] } }); assert.equal(r.statusCode, 200);
assert.equal(await okSend(V, "agora posso"), true, "Plug soma chat.send");
assert.equal(await okSend(U, "Rei sem send"), false);
const sent = (await postMessage(db, ms, chat(V), ch1, "ok")).value.message;
const rx = (who, on = true) => reactToMessage(db, ms, who.subjectId, ch1, sent.id, "👍", on);
assert.equal((await rx(V)).ok, true, "todos = chat.react: pode reagir");
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: ["call.connect"] } });
assert.equal((await rx(V)).error, "no-permission", "sem chat.react");
assert.equal((await rx(M1)).ok, true, "Oficial reage sempre");
// mídia: precisa de chat.send E chat.attach (testado pelo acesso)
const acc = (who) => accessFor(db, who.subjectId, ch1);
assert.deepEqual([acc(V).canSend, acc(V).canAttach, acc(V).canReact], [true, false, false]);
assert.deepEqual([acc(M1).canSend, acc(M1).canAttach, acc(M1).canReact], [true, true, true]);
// conversa direta não depende de cargo
await sendRequest(db, o.id, "Mara"); 
// ---------- restaura o padrão e testa menções ----------
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: [...MEMBER_DEFAULT] } });
const send = async (who, text) => (await postMessage(db, ms, chat(who), ch1, text)).value.message;
const ids = (m) => m.mentions.map((x) => x.id).sort();
// @todos: só com chat.mention-all (Ugo tem via Rei; Vera e Milo não)
let msg = await send(V, "oi @todos"); assert.deepEqual(msg.mentions, []); assert.deepEqual(msg.mentionTags, []);
msg = await send(U, "atenção @todos"); assert.deepEqual(msg.mentionTags, [{ name: "todos", roleId: null }]);
assert.deepEqual(ids(msg), [o.id, m1.id, m2.id, v.id, w.id, GID].sort(), "todos menos o autor");
assert.ok(!ids(msg).includes(u.id), "o autor não se menciona");
// @cargo mencionável (Seven) por quem não tem mention-all
msg = await send(V, "chamando @Seven"); assert.deepEqual(ids(msg), [m2.id]); assert.deepEqual(msg.mentionTags, [{ name: "Seven", roleId: seven.id }]);
// @cargo não mencionável (Rei) por quem não pode
msg = await send(V, "chamando @Rei"); assert.deepEqual(ids(msg), []); assert.deepEqual(msg.mentionTags, []);
// ... mas quem pode, menciona
msg = await send(U, "chamando @Rei"); assert.deepEqual(ids(msg), [w.id]); assert.deepEqual(msg.mentionTags, [{ name: "Rei", roleId: rei.id }]);
// mistura com @nome
msg = await send(U, "@Vera e @Seven"); assert.deepEqual(ids(msg), [m2.id, v.id].sort());
// o cargo mencionado e a pessoa citada pelo nome não se repetem
msg = await send(U, "@Seven @Milo"); assert.deepEqual(ids(msg), [m2.id]);
// nome de cargo parecido não casa no meio da palavra
msg = await send(V, "@Sevenfold"); assert.deepEqual(ids(msg), []);
// Oficial (mention-all sempre) e Comandante
msg = await send(M1, "@todos"); assert.equal(msg.mentions.length, 6);

// ---------- token da chamada ----------
const tok = (who, body) => call(tokenRouter, "POST", "/", { auth: who, body, params: {}, header: () => "" });
r = await tok(V, { channelId: ch1 }); assert.equal(r.statusCode, 200); assert.deepEqual([r.body.canSpeak, r.body.canVideo], [true, true]);
assert.deepEqual(tokens.at(-1).access, { speak: true, video: true });
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: ["chat.send", "call.connect", "call.speak"] } });
r = await tok(W, { channelId: ch1 }); assert.deepEqual([r.body.canSpeak, r.body.canVideo], [true, false], "sem call.video: sem câmera nem tela");
assert.deepEqual(tokens.at(-1).access, { speak: true, video: false });
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: ["chat.send", "call.connect", "call.video"] } });
r = await tok(W, { channelId: ch1 }); assert.deepEqual([r.body.canSpeak, r.body.canVideo], [false, true], "sem call.speak: sem microfone");
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: ["chat.send"] } });
r = await tok(W, { channelId: ch1 }); assert.equal(r.statusCode, 403, "sem call.connect não entra no canal de voz");
r = await tok(M1, { channelId: ch1 }); assert.equal(r.statusCode, 200, "Oficial entra sempre");
r = await tok(O, { channelId: ch1 }); assert.equal(r.statusCode, 200);
r = await tok(W, { room: "salinha" }); assert.equal(r.statusCode, 200, "sala rápida não depende de cargo");
assert.deepEqual(tokens.at(-1).access, { speak: true, video: true });
// um cargo devolve o direito de entrar
r = await G("PATCH", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: mudo.id }, body: { permissions: ["call.connect", "call.speak"] } });
r = await tok(U, { channelId: ch1 }); assert.equal(r.statusCode, 200); assert.deepEqual([r.body.canSpeak, r.body.canVideo], [true, false]);
const ca = callAccessOf(group(), u.id); assert.deepEqual(ca, { connect: true, speak: true, video: false });
assert.equal(callAccessOf(group(), "usr_fora"), null);
const before = syncs.length; await applyGroupCallAccess(db, gid); assert.equal(syncs.length, before + 1); assert.equal(syncs.at(-1)[1], group().channels.length);
r = await G("PUT", "/:groupId/everyone", O, { params: P, body: { permissions: [...MEMBER_DEFAULT] } });

// ---------- renomear canal ----------
r = await G("POST", "/:groupId/channels", O, { params: P, body: { name: "Voz" } }); const ch2 = r.body.channel.id;
const rename = (who, channelId, name) => G("PATCH", "/:groupId/channels/:channelId", who, { params: { ...P, channelId }, body: { name } });
r = await rename(M1, ch2, "Novo"); assert.equal(r.statusCode, 403, "Oficial não renomeia (channels.edit é do Comandante e de cargos com a permissão)");
r = await rename(U, ch2, "Novo"); assert.equal(r.statusCode, 403);
r = await rename(V, ch2, "Sala de voz"); assert.equal(r.statusCode, 200, "Plug tem channels.edit"); assert.equal(r.body.channel.name, "Sala de voz");
for (const bad of ["", "   ", 5, null, "x".repeat(33)]) { r = await rename(O, ch2, bad); assert.equal(r.statusCode, 400, String(bad)); }
r = await rename(O, "chn_nao", "X"); assert.equal(r.statusCode, 404);
r = await rename(W, ch2, "X"); assert.equal(r.statusCode, 403);
r = await rename(O, ch1, "Papo"); assert.equal(r.statusCode, 200);
assert.deepEqual(group().channels.map((c) => c.name), ["Papo", "Sala de voz"]);
vw = await view(U); assert.deepEqual(vw.channels.map((c) => c.name), ["Papo", "Sala de voz"], "o app vê o nome novo");
// a mesma pessoa de fora não renomeia
const OUT = acct(await mk("Zeca"), "Zeca"); r = await rename(OUT, ch2, "Hack"); assert.equal(r.statusCode, 404);
r = await rename(O, ch2, "Sala de voz"); assert.equal(r.statusCode, 200, "mesmo nome não muda nada");

// ---------- apagar cargo, sair do grupo, registro ----------
r = await G("DELETE", "/:groupId/roles/:roleId", M1, { params: { ...P, roleId: seven.id } }); assert.equal(r.statusCode, 403);
r = await G("DELETE", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: seven.id } }); assert.equal(r.statusCode, 200);
assert.equal(group().roleAssignments[m2.id], undefined, "quem tinha o cargo o perde");
assert.deepEqual(group().roles.map((x) => x.name), ["Rei", "Plug", "Mudo"]);
r = await G("DELETE", "/:groupId/roles/:roleId", O, { params: { ...P, roleId: seven.id } }); assert.equal(r.statusCode, 404);
await G("POST", "/:groupId/leave", W, { params: P }); assert.equal(group().roleAssignments?.[w.id], undefined, "sair limpa os cargos");
// quem volta começa sem cargos
const j = await call(invitesRouter, "POST", "/join", { auth: W, body: { code }, params: {} }, true); assert.equal(j.statusCode, 200);
assert.deepEqual(standingOf(group(), w.id).roleIds, []);
// cargo guardado para um convidado (dado antigo/sujo) não conta
await db.update(() => { group().roleAssignments[GID] = [rei.id]; });
assert.deepEqual(standingOf(group(), GID).roleIds, [], "convidado nunca tem cargo personalizado");
assert.equal(can(standingOf(group(), GID), "members.kick"), false);
// id de cargo apagado guardado sem querer não conta nem dá permissão
await db.update(() => { group().roleAssignments[v.id] = ["rol_fantasma", plug.id]; });
assert.deepEqual(standingOf(group(), v.id).roleIds, [plug.id]);
// permissão fora da lista delegável guardada à mão não vale
await db.update(() => { group().roles[1].permissions = ["roles.manage", "channels.edit"]; });
assert.equal(can(standingOf(group(), v.id), "roles.manage"), false, "roles.manage nunca vem de cargo");
assert.equal(standingOf(group(), v.id).permissions.has("channels.edit"), true);
// registro
r = await G("GET", "/:groupId/audit", O, { params: P, query: {} });
const acts = r.body.entries.map((e) => e.action);
for (const a of ["role.create", "role.edit", "role.assign", "role.delete", "channel.rename"]) assert.ok(acts.includes(a), a);
const renameEntry = r.body.entries.find((e) => e.action === "channel.rename"); assert.match(renameEntry.detail, /→/);
// o Oficial vê o registro mas não muda cargos; limite de 20 cargos
await db.update(() => { group().roles = []; group().roleAssignments = {}; });
await db.update(() => { group().roles = Array.from({ length: 20 }, (_, i) => ({ id: "rol_" + i, name: "Cargo " + i, color: null, icon: null, hoist: false, mentionable: false, permissions: [], createdAt: 1 })); });
r = await create(O, { name: "Cargo 21" }); assert.equal(r.statusCode, 409, "limite de 20 cargos");
// convites ainda funcionam e o limite de permissões delegáveis é só o delegável
assert.ok(!ASSIGNABLE_PERMISSIONS.includes("roles.manage") && !ASSIGNABLE_PERMISSIONS.includes("owner.transfer") && !ASSIGNABLE_PERMISSIONS.includes("group.delete") && !ASSIGNABLE_PERMISSIONS.includes("group.edit") && !ASSIGNABLE_PERMISSIONS.includes("members.manage"));
console.log("routes21 ok");
