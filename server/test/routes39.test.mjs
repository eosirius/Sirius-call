// Canais de texto independentes e privacidade por canal (groups/channelAccess.ts): criar, vincular, privar, esconder, apagar.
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

// ---- criar voz continua criando só voz
r = await create(O, { name: "Sala 2" });
assert.equal(r.statusCode, 201); assert.equal(r.body.channel.type, "voice"); assert.equal(group().channels.length, 2);
assert.equal(group().channels[1].type, undefined, "voz continua sem o campo `type`");
const voice2 = r.body.channel.id;

// ---- texto casual
r = await create(O, { name: "geral-texto", type: "text" });
assert.equal(r.statusCode, 201);
assert.deepEqual([r.body.channel.type, r.body.channel.linkedChannelId, r.body.channel.private], ["text", null, false]);
const casual = r.body.channel.id;
assert.equal(group().channels.length, 3, "criou só o canal de texto (nada de voz junto)");
assert.equal(group().channels.find((c) => c.id === casual).type, "text");

// ---- texto vinculado (só a voz/palco do mesmo grupo)
r = await create(O, { name: "chat-sala-2", type: "text", linkedChannelId: voice2 });
assert.equal(r.statusCode, 201); assert.equal(r.body.channel.linkedChannelId, voice2); assert.equal(r.body.channel.private, false);
const linked = r.body.channel.id;
for (const bad of [casual, "nao-existe", linked, 5, ""]) assert.equal((await create(O, { name: "x", type: "text", linkedChannelId: bad })).statusCode, 400, `vínculo ${JSON.stringify(bad)}`);
assert.equal((await create(O, { name: "x", type: "text", linkedChannelId: voice2, private: true })).statusCode, 400, "vinculado não é privado");

// ---- só texto pode ser privado ou vinculado
for (const body of [{ name: "v", private: true }, { name: "v", type: "voice", private: true }, { name: "v", type: "stage", linkedChannelId: voiceId }, { name: "v", linkedChannelId: voiceId }, { name: "v", type: "voice", allowedRoles: ["a"] }]) {
  assert.equal((await create(O, body)).statusCode, 400, JSON.stringify(body));
}
assert.equal((await create(O, { name: "v", type: "alien" })).statusCode, 400);

// ---- cargos e canal privado
r = await G("POST", "/:groupId/roles", O, { params: P(), body: { name: "Mods" } }); assert.equal(r.statusCode, 201);
const roleMods = r.body.role.id;
r = await G("POST", "/:groupId/roles", O, { params: P(), body: { name: "Artistas" } }); const roleArt = r.body.role.id;
assert.equal((await G("PUT", "/:groupId/members/:userId/roles", O, { params: P({ userId: m1.id }), body: { roleIds: [roleMods] } })).statusCode, 200);

for (const bad of [{ allowedRoles: ["nao-existe"] }, { allowedRoles: [roleMods, roleMods] }, { allowedRoles: "x" }, { allowedRoles: [5] }]) {
  assert.equal((await create(O, { name: "secreto", type: "text", private: true, ...bad })).statusCode, 400, JSON.stringify(bad));
}
assert.equal((await create(O, { name: "secreto", type: "text", private: "sim" })).statusCode, 400);
r = await create(O, { name: "secreto", type: "text", private: true, allowedRoles: [roleMods] });
assert.equal(r.statusCode, 201); assert.equal(r.body.channel.private, true);
const secret = r.body.channel.id;
r = await create(O, { name: "so-equipe", type: "text", private: true });
const staffOnly = r.body.channel.id;
assert.deepEqual(group().channels.find((c) => c.id === staffOnly).allowedRoles, [], "privado sem cargos = só a equipe");

// ---- quem enxerga o quê (lista de canais)
const names = async (auth) => (await views(auth)).map((c) => c.name);
assert.deepEqual(await names(O), ["Geral", "Sala 2", "geral-texto", "chat-sala-2", "secreto", "so-equipe"].map((n) => (n === "Geral" ? group().channels[0].name : n)), "Comandante vê tudo");
const mara = await names(M1), milo = await names(M2);
assert.ok(mara.includes("secreto") && !mara.includes("so-equipe"), "Mara tem o cargo: vê o secreto, não o da equipe");
assert.ok(!milo.includes("secreto") && !milo.includes("so-equipe") && milo.includes("geral-texto") && milo.includes("chat-sala-2"), "Milo só vê os públicos");
const oView = await views(O), mView = await views(M1);
assert.deepEqual(oView.find((c) => c.id === secret).allowedRoles, [roleMods], "quem gere canais vê os cargos liberados");
assert.deepEqual(mView.find((c) => c.id === secret).allowedRoles, [], "os outros não");
assert.deepEqual([oView.find((c) => c.id === secret).type, oView.find((c) => c.id === secret).private], ["text", true]);
assert.equal(oView.find((c) => c.id === linked).linkedChannelId, voice2);
assert.equal(oView.find((c) => c.id === voiceId).type, "voice"); assert.equal(oView.find((c) => c.id === voiceId).private, false);

// ---- acesso por canal (as quatro faces)
const g0 = group();
const chan = (id) => g0.channels.find((c) => c.id === id);
assert.deepEqual(channelAccessOf(g0, chan(secret), m1.id), { view: true, join: true, send: true, manage: false });
assert.deepEqual(channelAccessOf(g0, chan(secret), m2.id), { view: false, join: false, send: false, manage: false });
assert.deepEqual(channelAccessOf(g0, chan(secret), o.id), { view: true, join: true, send: true, manage: true });
assert.deepEqual(channelAccessOf(g0, chan(secret), "gente-de-fora"), { view: false, join: false, send: false, manage: false });
assert.equal(isPrivateChannel(chan(secret)), true); assert.equal(isPrivateChannel(chan(casual)), false); assert.equal(isPrivateChannel(chan(voiceId)), false);
assert.deepEqual([channelKindOf(chan(voiceId)), channelKindOf(chan(casual))], ["voice", "text"]);
assert.deepEqual(viewerIds(g0, chan(secret)).sort(), [o.id, m1.id].sort());
assert.equal(viewerIds(g0, chan(casual)), g0.memberIds, "público = todos os membros");
assert.equal(visibleChannels(g0, m2.id).length, g0.channels.length - 2);

// ---- chat: quem não enxerga nem escreve, nem lê, nem é avisado
assert.ok(findChannelForMember(db, m1.id, secret)); assert.equal(findChannelForMember(db, m2.id, secret), null); assert.equal(findChannelForMember(db, x.id, staffOnly), null);
assert.equal(accessFor(db, m2.id, secret), null);
assert.deepEqual(accessFor(db, o.id, secret).recipients.sort(), [o.id, m1.id].sort());
assert.equal(accessFor(db, m2.id, casual).recipients.length, 4);
let post = await postMessage(db, store, M2, secret, "oi?");
assert.equal(post.ok, false); assert.equal(post.error, "not-found", "para quem não enxerga o canal não existe");
post = await postMessage(db, store, M1, secret, "segredo da Mara");
assert.equal(post.ok, true); assert.deepEqual([...post.value.recipients].sort(), [o.id, m1.id].sort(), "só quem enxerga é avisado");
assert.deepEqual(typingTargets(db, M1, secret).recipients, [o.id]);
assert.equal(typingTargets(db, M2, secret), null);
post = await postMessage(db, store, M2, casual, "olá texto casual"); assert.equal(post.ok, true); assert.equal(post.value.recipients.length, 4);

// ---- busca não vaza canal privado nem mensagem dele
let found = await searchAll(db, store, m2.id, "segredo");
assert.equal(found.messages.length, 0, "Milo não acha a mensagem do canal privado");
assert.equal((await searchAll(db, store, m2.id, "secreto")).channels.length, 0, "nem o nome do canal");
found = await searchAll(db, store, m1.id, "segredo"); assert.equal(found.messages.length, 1);
assert.equal((await searchAll(db, store, m1.id, "secreto")).channels.length, 1);
assert.equal((await searchAll(db, store, m2.id, "geral-texto")).channels.length, 1, "canal de texto público aparece");

// ---- canal de texto não tem chamada
{
  const route = find(tokenRouter, "POST", "/");
  assert.ok(route, "POST /api/token existe");
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res);
  await new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res));
    let i = 0; const req = { auth: O, body: { channelId: casual }, params: {}, query: {}, headers: {}, ip: "1.1.1.1" };
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
  assert.equal(res.statusCode, 400); assert.match(res.body.error, /só de texto/);
}

// ---- editar privacidade e vínculo
assert.equal((await patch(O, voiceId, { private: true })).statusCode, 400, "voz não vira privada");
assert.equal((await patch(O, casual, { private: true, linkedChannelId: voiceId })).statusCode, 400, "privado e vinculado juntos: erro");
assert.equal((await patch(M1, casual, { private: true })).statusCode, 403, "quem não gere canais não muda");
r = await patch(O, casual, { private: true, allowedRoles: [roleArt] });
assert.equal(r.statusCode, 200); assert.equal(r.body.channel.private, true);
assert.ok(!(await names(M2)).includes("geral-texto"), "ficou escondido na hora");
assert.ok(!(await names(M1)).includes("geral-texto"), "Mara não tem o cargo Artistas");
assert.equal(accessFor(db, m2.id, casual), null);
// dar o cargo libera
await G("PUT", "/:groupId/members/:userId/roles", O, { params: P({ userId: m2.id }), body: { roleIds: [roleArt] } });
assert.ok((await names(M2)).includes("geral-texto"), "com o cargo, volta a enxergar");
assert.equal((await postMessage(db, store, M2, casual, "agora posso")).ok, true);
// vincular tira da privacidade
r = await patch(O, casual, { linkedChannelId: voiceId });
assert.equal(r.statusCode, 200); assert.deepEqual([r.body.channel.linkedChannelId, r.body.channel.private], [voiceId, false]);
assert.deepEqual(group().channels.find((c) => c.id === casual).allowedRoles, undefined, "limpou os cargos");
assert.ok((await names(X)).includes("geral-texto"), "vinculado é público");
// desvincular
r = await patch(O, casual, { linkedChannelId: null });
assert.equal(r.statusCode, 200); assert.equal(r.body.channel.linkedChannelId, null);
assert.equal(group().channels.find((c) => c.id === casual).linkedChannelId, undefined);
// vincular a um canal que não é de voz/palco
assert.equal((await patch(O, casual, { linkedChannelId: linked })).statusCode, 400);
assert.equal((await patch(O, casual, { linkedChannelId: "nao-existe" })).statusCode, 400);
// tornar público de novo
await patch(O, casual, { private: true, allowedRoles: [] });
r = await patch(O, casual, { private: false });
assert.equal(r.body.channel.private, false); assert.ok((await names(X)).includes("geral-texto"));
assert.equal((await patch(O, casual, { private: "sim" })).statusCode, 400);
assert.equal((await patch(O, casual, {})).statusCode, 400);

// ---- o tipo nunca muda: PATCH ignora `type`
assert.equal(group().channels.find((c) => c.id === casual).type, "text");
r = await patch(O, casual, { type: "voice", name: "renomeado" });
assert.equal(group().channels.find((c) => c.id === casual).type, "text", "mudar o tipo não existe");

// ---- apagar cargo limpa a lista do canal privado
await patch(O, secret, { allowedRoles: [roleMods, roleArt] });
assert.deepEqual(group().channels.find((c) => c.id === secret).allowedRoles, [roleMods, roleArt]);
assert.equal((await G("DELETE", "/:groupId/roles/:roleId", O, { params: P({ roleId: roleArt }) })).statusCode, 200);
assert.deepEqual(group().channels.find((c) => c.id === secret).allowedRoles, [roleMods], "cargo apagado sai da lista");
await G("DELETE", "/:groupId/roles/:roleId", O, { params: P({ roleId: roleMods }) });
assert.deepEqual(group().channels.find((c) => c.id === secret).allowedRoles, []);
assert.equal(findChannelForMember(db, m1.id, secret), null, "sem cargo e sem canal liberado: Mara perde o acesso");
assert.ok(findChannelForMember(db, o.id, secret), "o Comandante continua vendo");

// ---- apagar o canal de voz desvincula os textos dele
assert.equal(group().channels.find((c) => c.id === linked).linkedChannelId, voice2);
assert.equal((await G("DELETE", "/:groupId/channels/:channelId", O, { params: P({ channelId: voice2 }) })).statusCode, 200);
assert.equal(group().channels.find((c) => c.id === linked).linkedChannelId, undefined, "o texto virou canal de texto comum");
assert.ok(group().channels.some((c) => c.id === linked), "e continua existindo");
// apagar um canal de texto apaga as mensagens dele
await postMessage(db, store, O, linked, "vai sumir");
assert.equal((await G("DELETE", "/:groupId/channels/:channelId", O, { params: P({ channelId: linked }) })).statusCode, 200);
assert.equal((await store.list(linked, { limit: 50 })).messages.length, 0, "mensagens apagadas junto");

// ---- normalização pura
const shapeGroup = { memberIds: [], channels: [{ id: "v", name: "v", createdAt: 0 }, { id: "t", name: "t", type: "text", createdAt: 0 }], roles: [{ id: "r1" }] };
assert.deepEqual(normalizeShape(shapeGroup, { type: "text", private: true, allowedRoles: ["r1"] }).value, { private: true, allowedRoles: ["r1"] });
assert.equal(normalizeShape(shapeGroup, { type: "text", private: true, allowedRoles: ["r9"] }).ok, false);
assert.equal(normalizeShape(shapeGroup, { type: "text", linkedChannelId: "t" }).ok, false, "texto não vincula a texto");
assert.deepEqual(normalizeShape(shapeGroup, { type: "text", linkedChannelId: "v" }).value, { linkedChannelId: "v" });
assert.deepEqual(normalizeShape(shapeGroup, { type: "text", private: false, allowedRoles: [] }).value, {});
assert.equal(normalizeShape(shapeGroup, { private: true }).ok, false, "voz não é privada");
assert.deepEqual(normalizeShape(shapeGroup, {}).value, {});
assert.equal(normalizeShape(shapeGroup, { type: "text", private: true, allowedRoles: new Array(21).fill("r1") }).ok, false);

// ================= o lado do app (lib/channels.ts, puro) =================
const clientSrc = new URL("../../client/src/", import.meta.url);
const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
const outDir = await mkdtemp(path.join(os.tmpdir(), "e39c-"));
await writeFile(path.join(outDir, "package.json"), '{"type":"module"}');
{
  const source = await readFile(new URL("lib/channels.ts", clientSrc), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  await mkdir(outDir, { recursive: true }); await writeFile(path.join(outDir, "channels.js"), js);
}
const lib = await import(pathToFileURL(path.join(outDir, "channels.js")).href);
{
  const vc = { id: "v", name: "Sala", type: "voice" }, st = { id: "s", name: "Palco", type: "stage" }, old = { id: "o", name: "Antigo" };
  const tx = { id: "t", name: "texto", type: "text", linkedChannelId: null, private: false };
  const lk = { id: "l", name: "chat-sala", type: "text", linkedChannelId: "v", private: false };
  const pv = { id: "p", name: "equipe", type: "text", linkedChannelId: null, private: true, allowedRoles: ["r1"] };
  const grp = { channels: [vc, st, old, tx, lk, pv] };
  assert.deepEqual(lib.voiceChannels(grp).map((c) => c.id), ["v", "s", "o"], "canais sem `type` são de voz");
  assert.deepEqual(lib.textChannels(grp).map((c) => c.id), ["t", "l", "p"]);
  assert.deepEqual([lib.channelKind(vc), lib.channelKind(st), lib.channelKind(old), lib.channelKind(tx)], ["voice", "stage", "voice", "text"]);
  assert.deepEqual([lib.isTextOnly(tx), lib.isTextOnly(vc)], [true, false]);
  assert.equal(lib.linkedParent(grp, lk).id, "v"); assert.equal(lib.linkedParent(grp, tx), null); assert.equal(lib.linkedParent({ channels: [] }, lk), null, "voz que eu não enxergo");
  assert.match(lib.textRowTitle(grp, vc), /^Chat do canal de voz Sala/); assert.match(lib.textRowTitle(grp, tx), /^Canal de texto/);
  assert.match(lib.textRowTitle(grp, lk), /Chat do canal de voz Sala/); assert.match(lib.textRowTitle(grp, pv), /privado/);
  assert.deepEqual([lib.kindLabel(vc), lib.kindLabel(st), lib.kindLabel(tx)], ["Canal de voz", "Canal de palco", "Canal de texto"]);
  // o que o diálogo manda ao servidor
  assert.deepEqual(lib.accessOf(null), { mode: "casual", linkedChannelId: "", private: false, allowedRoles: [] });
  assert.deepEqual(lib.accessOf(lk), { mode: "linked", linkedChannelId: "v", private: false, allowedRoles: [] });
  assert.deepEqual(lib.accessOf(pv), { mode: "casual", linkedChannelId: "", private: true, allowedRoles: ["r1"] });
  assert.deepEqual(lib.createFields(lib.accessOf(null)), {});
  assert.deepEqual(lib.createFields({ mode: "linked", linkedChannelId: "v", private: true, allowedRoles: ["r1"] }), { linkedChannelId: "v" }, "vinculado nunca vai como privado");
  assert.deepEqual(lib.createFields({ mode: "casual", linkedChannelId: "v", private: true, allowedRoles: ["r1"] }), { private: true, allowedRoles: ["r1"] }, "casual ignora o vínculo que sobrou");
  assert.deepEqual(lib.editFields({ mode: "casual", linkedChannelId: "v", private: false, allowedRoles: ["r1"] }), { linkedChannelId: null, private: false, allowedRoles: [] }, "desvincular manda null");
  assert.deepEqual(lib.editFields({ mode: "linked", linkedChannelId: "v", private: true, allowedRoles: ["r1"] }), { linkedChannelId: "v", private: false, allowedRoles: [] });
  assert.equal(lib.sameAccess(lib.accessOf(pv), { ...lib.accessOf(pv), linkedChannelId: "x" }), true, "o vínculo que sobrou num canal casual não conta");
  assert.equal(lib.sameAccess(lib.accessOf(pv), { ...lib.accessOf(pv), allowedRoles: ["r2"] }), false);
  assert.equal(lib.sameAccess(lib.accessOf(lk), { ...lib.accessOf(lk), linkedChannelId: "s" }), false);
  assert.equal(lib.sameAccess(lib.accessOf(tx), lib.accessOf(lk)), false);
}
// as peças da tela estão ligadas
const src = (f) => readFile(new URL(f, clientSrc), "utf8");
const sidebar = await src("components/shell/Sidebar.tsx");
assert.ok(sidebar.includes("voiceChannels(viewed)") && sidebar.includes("<ChannelGlyph channel={channel} chat />") && sidebar.includes('kind="text"'), "a Sidebar separa voz e texto e tem o + de texto");
const menu = await src("components/shell/ChannelContextMenu.tsx");
assert.ok(menu.includes('lazy(() => import("../groups/EditChannelDialog"))'), "o editor de privacidade é carregado sob demanda");
assert.ok(menu.includes('onCreate("text")') && menu.includes("Editar canal e privacidade"));
const strip = await src("components/shell/ChannelStrip.tsx");
assert.ok(strip.includes("isTextOnly(channel)") && strip.includes("<TextPill"), "a faixa do celular tem a pílula de texto");
const cmds = await src("lib/commands.ts");
assert.ok(cmds.includes("voiceChannels(group).map"), "a paleta só oferece entrar em canal com chamada");
const glyph = await src("components/shell/ChannelGlyph.tsx");
assert.ok(glyph.includes("LockIcon") && glyph.includes("LinkIcon") && glyph.includes("ChatIcon"), "ícones de privado, vinculado e casual");
const rolesLib = await src("lib/roles.ts");
for (const fn of ["canViewChannel", "canJoinChannel", "canSendInChannel", "canManageChannel"]) assert.ok(rolesLib.includes(`export function ${fn}`), fn);

// ---- registro de moderação
const trail = group().audit.map((a) => `${a.action}:${a.detail}`);
assert.ok(trail.some((t) => t.startsWith("channel.create:geral-texto (texto, público)")), "criação de texto registrada");
assert.ok(trail.some((t) => t.startsWith("channel.create:secreto (texto, privado (1 cargo))")), "criação de privado registrada");
assert.ok(trail.some((t) => t.startsWith("channel.privacy:") && t.includes("vinculado a")), "mudança de privacidade registrada");

console.log("routes39 ok");
