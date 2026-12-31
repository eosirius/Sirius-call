// Ausente automático (friends/friends.ts autoAway + PUT /api/friends/status {auto}).
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { friendsRouter } from "../.test-build/routes/friends.js";
import { autoAway, isAutoAway, presenceOf, setPresence } from "../.test-build/friends/friends.js";
import { buildFriendsOverview } from "../.test-build/friends/view.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e49-"));
const db = await initDatabase(dir);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [a, b] = [await mk("Alice"), await mk("Bruno")];
const A = { kind: "user", subjectId: a.id, displayName: "Alice" };
async function call(m, p, req) {
  const route = friendsRouter.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p}`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (x) => ((res.body = x), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const status = (who, body) => call("PUT", "/status", { auth: who, body, params: {}, ip: "1.1.1.1" });

// ---- parado: Disponível -> Ausente automático
let r = await status(A, { auto: "away" });
assert.equal(r.statusCode, 200); assert.equal(r.body.applied, true); assert.equal(r.body.presence, "idle"); assert.equal(r.body.presenceAuto, true);
assert.equal(presenceOf(db, a.id), "idle"); assert.equal(isAutoAway(db, a.id), true);
// repetir não muda nada
r = await status(A, { auto: "away" }); assert.equal(r.body.applied, false);
// voltou: Disponível
r = await status(A, { auto: "back" });
assert.equal(r.body.applied, true); assert.equal(r.body.presence, "online"); assert.equal(isAutoAway(db, a.id), false);
assert.equal(db.get().users.find((u) => u.id === a.id).presenceAuto, undefined, "o marcador some");
r = await status(A, { auto: "back" }); assert.equal(r.body.applied, false, "voltar sem estar ausente não faz nada");

// ---- nunca passa por cima de uma escolha da pessoa
for (const mode of ["dnd", "invisible", "idle"]) {
  await setPresence(db, a.id, mode);
  r = await status(A, { auto: "away" });
  assert.equal(r.body.applied, false, `away não mexe em ${mode}`); assert.equal(r.body.presence, mode);
  r = await status(A, { auto: "back" });
  assert.equal(r.body.applied, false, `back não desfaz ${mode} escolhido`); assert.equal(presenceOf(db, a.id), mode);
}
// Ausente escolhido pela pessoa NÃO é automático, mesmo depois de um automático anterior
await setPresence(db, a.id, "online");
await status(A, { auto: "away" });
await setPresence(db, a.id, "idle"); // ela escolheu Ausente manualmente
assert.equal(isAutoAway(db, a.id), false, "troca manual apaga o marcador");
assert.equal((await status(A, { auto: "back" })).body.applied, false, "o app não a tira do Ausente que ela escolheu");
// Não perturbar escolhido depois do automático também apaga
await setPresence(db, a.id, "online");
await status(A, { auto: "away" });
r = await call("PUT", "/status", { auth: A, body: { status: "dnd" }, params: {}, ip: "1.1.1.1" });
assert.equal(r.statusCode, 200); assert.equal(isAutoAway(db, a.id), false); assert.equal(presenceOf(db, a.id), "dnd");
// escolher "online" na mão também limpa
await setPresence(db, a.id, "online"); await status(A, { auto: "away" });
await call("PUT", "/status", { auth: A, body: { status: "online" }, params: {}, ip: "1.1.1.1" });
assert.equal(presenceOf(db, a.id), "online"); assert.equal(db.get().users.find((u) => u.id === a.id).presenceAuto, undefined);

// ---- o que os amigos veem: Ausente
await status(A, { auto: "away" });
assert.equal(presenceOf(db, a.id), "idle");
// ---- a visão da própria pessoa traz presenceAuto
{
  assert.equal(buildFriendsOverview(db, a.id, [], () => false).presenceAuto, true, "ausente automático aparece na visão");
  await status(A, { auto: "back" });
  assert.equal(buildFriendsOverview(db, a.id, [], () => false).presenceAuto, false);
  await status(A, { auto: "away" });
}

// ---- erros
assert.equal((await status(A, { auto: "xyz" })).statusCode, 400);
assert.equal((await status(A, { auto: 1 })).statusCode, 400);
assert.equal((await status(A, { auto: null })).statusCode, 400, "null não vale");
assert.equal((await status(A, {})).statusCode, 400, "sem status nem auto continua inválido");
// outra pessoa não mexe na minha
await status(A, { auto: "back" });
await status({ kind: "user", subjectId: b.id, displayName: "Bruno" }, { auto: "away" });
assert.equal(presenceOf(db, a.id), "online"); assert.equal(presenceOf(db, b.id), "idle");
// conta inexistente / convidado não quebram
assert.deepEqual(await autoAway(db, "usr_0000000000000000", "away"), { applied: false, presence: "online" });
// ritmo: 30 por minuto
let last; for (let i = 0; i < 40; i++) last = await status(A, { auto: i % 2 ? "back" : "away" });
assert.equal(last.statusCode, 429);
// ---- regra do client (lib/presence/autoAway.ts)
{
  const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
  const clientSrc = new URL("../../client/src/", import.meta.url);
  const load = async (f) => {
    const src = await readFile(new URL(f, clientSrc), "utf8");
    const js = ts.transpileModule(src.replace(/^import .*$/gm, ""), { compilerOptions: { module: 99, target: 9 } }).outputText;
    return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  };
  const lib = await load("lib/presence/autoAway.ts");
  assert.equal(lib.AUTO_AWAY_AFTER_MS, 600_000, "10 minutos");
  assert.equal(lib.isIdle(1_000_000, 1_000_000 - 599_999), false);
  assert.equal(lib.isIdle(1_000_000, 1_000_000 - 600_000), true);
  assert.equal(lib.isIdle(100, 5, 50), true, "limite configurável");
  const store = new Map(); const events = [];
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }, dispatchEvent: (e) => events.push(e.type), addEventListener() {}, removeEventListener() {} };
  const RealEvent = globalThis.Event; globalThis.Event = class { constructor(t) { this.type = t; } };
  assert.equal(lib.isAutoAwayEnabled(), true, "ligado por padrão");
  lib.setAutoAwayEnabled(false); assert.equal(lib.isAutoAwayEnabled(), false);
  lib.setAutoAwayEnabled(true); assert.equal(lib.isAutoAwayEnabled(), true); assert.equal(store.has("discord-lite:auto-away"), false, "ligar apaga a chave");
  assert.equal(events.length, 2);
  // atividade: vale a mais recente entre a desta aba e a de qualquer outra
  assert.equal(lib.lastActivity(500), 500, "sem nada anotado, usa a da aba");
  lib.noteActivity(900); assert.equal(lib.lastActivity(500), 900, "outra aba mexeu mais recentemente");
  assert.equal(lib.lastActivity(2000), 2000, "esta aba mexeu mais recentemente");
  store.set("discord-lite:last-activity", "lixo"); assert.equal(lib.lastActivity(7), 7, "valor corrompido é ignorado");
  delete globalThis.window; globalThis.Event = RealEvent;
  // ligações de tela
  const src = (f) => readFile(new URL(f, clientSrc), "utf8");
  const app = await src("App.tsx");
  assert.ok(app.includes("<AutoAway inCall={session !== null} />"), "o app monta o AutoAway com o estado da chamada");
  const comp = await src("components/status/AutoAway.tsx");
  assert.ok(comp.includes('autoAway("away")') && comp.includes('autoAway("back")'), "avisa que ficou parado e que voltou");
  assert.ok(comp.includes("state.inCall") && comp.includes('state.presence !== "online"'), "nunca em chamada e só quem está Disponível");
  const tab = await src("components/settings/NotificationsTab.tsx");
  assert.ok(tab.includes("Ficar Ausente sozinho") && tab.includes("setAutoAwayEnabled"), "tem o interruptor nas configurações");
}

console.log("routes49 ok");
