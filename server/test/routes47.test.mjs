// Categorias de canais (groups/categories.ts): criar, renomear, apagar, pôr canais; só organização, nunca acesso.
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


const cat = (m, p, auth, body = {}, extra = {}) => G(m, p, auth, { params: P(extra), body });
const newCat = (auth, name) => cat("POST", "/:groupId/categories", auth, { name });
const setCat = (auth, channelId, categoryId) => cat("PUT", "/:groupId/channels/:channelId/category", auth, { categoryId }, { channelId });
const groupView = async (auth) => (await G("GET", "/", auth)).body.groups.find((g) => g.id === gid);

// ---- canais: um de voz (o do grupo), um de texto comum, um de texto privado
r = await create(O, { name: "Papo", type: "text" }); assert.equal(r.statusCode, 201);
const textId = r.body.channel.id;
r = await create(O, { name: "Staff", type: "text", private: true }); assert.equal(r.statusCode, 201);
const privId = r.body.channel.id;

// ---- criar
r = await newCat(O, "  Salas   de voz "); assert.equal(r.statusCode, 201);
assert.equal(r.body.category.name, "Salas de voz", "espaços em excesso saem");
const c1 = r.body.category.id;
assert.match(c1, /^cat_/);
assert.equal((await newCat(O, "salas DE VOZ")).statusCode, 409, "nome repetido (sem ligar para caixa)");
assert.equal((await newCat(O, "salas de voz")).body.error, "Já existe uma categoria com esse nome.");
assert.equal((await newCat(O, "")).statusCode, 400);
assert.equal((await newCat(O, "   ")).statusCode, 400);
assert.equal((await newCat(O, 5)).statusCode, 400);
assert.equal((await newCat(O, "x".repeat(33))).statusCode, 400);
assert.equal((await newCat(O, "x".repeat(32))).statusCode, 201, "32 vale");
assert.equal((await newCat(O, "a\u0007b")).statusCode, 400, "caractere de controle");
// permissão: Tripulante e Oficial não gerem categorias (channels.edit)
assert.equal((await newCat(M1, "Intrusa")).statusCode, 403);
r = await G("PUT", "/:groupId/members/:userId/role", O, { params: P({ userId: m2.id }), body: { role: "moderator" } });
assert.equal(r.statusCode, 200, "Milo virou Oficial");
assert.equal((await newCat(M2, "Intrusa")).statusCode, 403, "Oficial não tem channels.edit");
assert.equal((await newCat(X, "Intrusa")).statusCode, 403);
assert.equal(group().categories.length, 2);

// ---- pôr canais
assert.equal((await setCat(O, voiceId, c1)).statusCode, 200);
assert.equal((await setCat(O, textId, c1)).body.changed, true);
assert.equal((await setCat(O, textId, c1)).body.changed, false, "repetir não muda");
assert.equal((await setCat(O, textId, "cat_inexistente")).statusCode, 404);
assert.equal((await setCat(O, "chn_nao_existe", c1)).statusCode, 404);
assert.equal((await setCat(O, textId, 7)).statusCode, 400);
assert.equal((await setCat(O, textId, "")).statusCode, 400);
assert.equal((await setCat(M1, privId, c1)).statusCode, 403);
assert.equal((await setCat(M2, privId, c1)).statusCode, 403);

// ---- a view: todos veem as categorias; categoryId vem no canal
let v = await groupView(M1);
assert.deepEqual(v.categories.map((c) => c.name), ["Salas de voz", "x".repeat(32)]);
assert.equal(v.channels.find((c) => c.id === voiceId).categoryId, c1);
assert.equal(v.channels.find((c) => c.id === textId).categoryId, c1);
assert.equal(v.channels.find((c) => c.id === privId), undefined, "o canal privado continua invisível para Mara");
v = await groupView(O);
assert.equal(v.channels.find((c) => c.id === privId).categoryId, null);

// ---- categoria NÃO muda acesso: privar um canal categorizado continua escondendo
assert.equal((await setCat(O, privId, c1)).statusCode, 200);
assert.equal((await groupView(M1)).channels.some((c) => c.id === privId), false, "categoria não revela canal privado");
assert.equal((await groupView(O)).channels.find((c) => c.id === privId).categoryId, c1);
assert.equal((await setCat(O, privId, null)).body.changed, true);

// ---- renomear
r = await cat("PATCH", "/:groupId/categories/:categoryId", O, { name: "Voz" }, { categoryId: c1 });
assert.equal(r.statusCode, 200); assert.equal(r.body.category.name, "Voz");
assert.equal((await cat("PATCH", "/:groupId/categories/:categoryId", O, { name: "x".repeat(32) }, { categoryId: c1 })).statusCode, 409, "renomear para nome de outra");
assert.equal((await cat("PATCH", "/:groupId/categories/:categoryId", O, { name: "VOZ" }, { categoryId: c1 })).statusCode, 200, "mudar só a caixa do próprio nome é permitido");
assert.equal((await cat("PATCH", "/:groupId/categories/:categoryId", O, { name: "" }, { categoryId: c1 })).statusCode, 400);
assert.equal((await cat("PATCH", "/:groupId/categories/:categoryId", O, { name: "Z" }, { categoryId: "cat_nada" })).statusCode, 404);
assert.equal((await cat("PATCH", "/:groupId/categories/:categoryId", M1, { name: "Z" }, { categoryId: c1 })).statusCode, 403);

// ---- apagar libera os canais e não apaga canal
r = await cat("DELETE", "/:groupId/categories/:categoryId", M1, {}, { categoryId: c1 }); assert.equal(r.statusCode, 403);
r = await cat("DELETE", "/:groupId/categories/:categoryId", O, {}, { categoryId: c1 });
assert.equal(r.statusCode, 200); assert.equal(r.body.freed, 2);
assert.equal(group().channels.some((c) => c.categoryId !== undefined), false, "nenhum canal ficou apontando para a categoria apagada");
assert.equal(group().channels.length, 3, "canais continuam existindo");
assert.equal((await cat("DELETE", "/:groupId/categories/:categoryId", O, {}, { categoryId: c1 })).statusCode, 404);
assert.deepEqual((await groupView(M1)).categories.map((c) => c.name), ["x".repeat(32)]);

// ---- limite de 10
for (let i = 0; i < 9; i++) assert.equal((await newCat(O, "cat" + i)).statusCode, 201);
assert.equal(group().categories.length, 10);
r = await newCat(O, "demais"); assert.equal(r.statusCode, 409); assert.match(r.body.error, /Limite de 10/);
// ---- outra constelação: id de categoria de lá não vale aqui
const other = await G("POST", "/", X, { body: { name: "Outra" } });
const og = other.body.group.id;
const oc = await G("POST", "/:groupId/categories", X, { params: { groupId: og }, body: { name: "Lá" } });
assert.equal(oc.statusCode, 201);
assert.equal((await setCat(O, textId, oc.body.category.id)).statusCode, 404, "categoria de outro grupo");
assert.equal((await G("POST", "/:groupId/categories", X, { params: { groupId: gid }, body: { name: "x" } })).statusCode, 403, "não é membro com permissão aqui");

// ---- auditoria: as ações aparecem (e quem está sem permissão não vê o registro)
r = await G("GET", "/:groupId/audit", O, { params: P() });
const lines = r.body.entries.filter((e) => e.action === "category.edit").map((e) => e.detail);
assert.ok(lines.some((d) => d === 'criou "Salas de voz"'), "criou");
assert.ok(lines.some((d) => d.includes('"Salas de voz" virou "Voz"')), "renomeou");
assert.ok(lines.some((d) => d.includes('foi para "Salas de voz"')), "pôs canal");
assert.ok(lines.some((d) => d === 'apagou "VOZ"'), "apagou");

// (o limitador de 60 mudanças por minuto também barra spam)
let last; for (let i = 0; i < 70; i++) last = await newCat(O, "spam" + i);
assert.equal(last.statusCode, 429);

// ---- regra do client (lib/channels.ts categorySections) e estado recolhido (lib/groups/collapsed.ts)
{
  const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
  const clientSrc = new URL("../../client/src/", import.meta.url);
  const load = async (f) => {
    const src = await readFile(new URL(f, clientSrc), "utf8");
    const js = ts.transpileModule(src.replace(/^import .*$/gm, ""), { compilerOptions: { module: 99, target: 9 } }).outputText;
    return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  };
  const lib = await load("lib/channels.ts");
  const g = { categories: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "vazia", name: "Vazia" }] };
  const chans = [{ id: "1", categoryId: "b" }, { id: "2" }, { id: "3", categoryId: "a" }, { id: "4", categoryId: "apagada" }, { id: "5", categoryId: "a" }, { id: "6", categoryId: null }];
  const secs = lib.categorySections(g, chans, false);
  assert.deepEqual(secs.map((x) => x.category?.id ?? null), [null, "a", "b"], "soltos primeiro, depois as categorias na ordem; a vazia some");
  assert.deepEqual(secs[0].channels.map((c) => c.id), ["2", "4", "6"], "categoria que não existe mais cai nos soltos");
  assert.deepEqual(secs[1].channels.map((c) => c.id), ["3", "5"], "ordem original dentro da categoria");
  assert.deepEqual(lib.categorySections(g, chans, true).map((x) => x.category?.id ?? null), [null, "a", "b", "vazia"], "quem gere vê a pasta vazia");
  assert.deepEqual(lib.categorySections({}, chans, true).map((x) => x.category?.id ?? null), [null], "sem categorias, tudo solto");
  assert.deepEqual(lib.categorySections(g, [], false), []);

  // recolhidas: localStorage de mentira
  const store = new Map(); const events = [];
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, dispatchEvent: (e) => events.push(e.type), addEventListener() {}, removeEventListener() {} };
  const RealEvent = globalThis.Event;
  globalThis.Event = class { constructor(t) { this.type = t; } };
  const col = await load("lib/groups/collapsed.ts");
  assert.equal(col.isCollapsed("a"), false);
  col.setCollapsed("a", true); col.setCollapsed("b", true);
  assert.equal(col.isCollapsed("a"), true); assert.equal(col.collapsedSnapshot(), "a,b");
  col.setCollapsed("a", false);
  assert.equal(col.isCollapsed("a"), false); assert.equal(col.isCollapsed("b"), true);
  assert.equal(events.length, 3, "cada mudança avisa a tela");
  store.set("discord-lite:collapsed-categories", "{lixo");
  assert.equal(col.collapsedSnapshot(), "", "valor corrompido vira vazio, sem lançar erro");
  store.set("discord-lite:collapsed-categories", JSON.stringify(["x", 5, null, "y"]));
  assert.equal(col.collapsedSnapshot(), "x,y", "só textos valem");
  delete globalThis.window; globalThis.Event = RealEvent;
}

// ---- ligações na tela
{
  const src = (f) => readFile(new URL(f, new URL("../../client/src/", import.meta.url)), "utf8");
  const side = await src("components/shell/Sidebar.tsx");
  assert.ok(side.includes("categorySections(") && side.includes("CategoryHeader") && side.includes("useCollapsedCategories"), "a Sidebar usa as categorias");
  const menu = await src("components/shell/ChannelContextMenu.tsx");
  assert.ok(menu.includes("setChannelCategory(group.id, channel.id") && menu.includes("Nova categoria"), "o menu do canal escolhe e cria categoria");
  const strip = await src("components/shell/ChannelStrip.tsx");
  assert.ok(strip.includes("categorySections(group, group.channels, false)") && strip.includes("Categoria ${section.category.name}"), "a faixa do celular mostra o rótulo da categoria");
  const audit = await src("lib/audit.ts");
  assert.ok(audit.includes('"category.edit"'), "o registro entende category.edit");
}

console.log("routes47 ok");
