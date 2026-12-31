// Horário silencioso: notify/quiet.ts + PUT /api/notifications { quiet } + aviso com o app fechado.
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { notificationsRouter } from "../.test-build/routes/notifications.js";
import { parseQuiet, isQuietAt } from "../.test-build/notify/quiet.js";
import { pushNewMessage } from "../.test-build/push/push.js";
import { createGroup } from "../.test-build/groups/groups.js";


const dir = await mkdtemp(path.join(os.tmpdir(), "e53-"));
const db = await initDatabase(dir);
const ana = await registerUser(db, "Ana", "senha-bem-longa-1");
const bia = await registerUser(db, "Bia", "senha-bem-longa-1");
const A = { kind: "user", subjectId: ana.id, displayName: "Ana" };
const B = { kind: "user", subjectId: bia.id, displayName: "Bia" };

async function call(m, p, req) {
  const route = notificationsRouter.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p}`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => { res.json = (b) => ((res.body = b), resolve(res), res); const next = (e) => { if (e) return reject(e); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); }; next(); });
}
const N = (m, auth, body = {}) => call(m, "/", { auth, body, params: {}, query: {}, headers: {} });

// BRT = UTC-3: 23:00 BRT = 02:00 UTC do dia seguinte
const at = (h, m = 0) => Date.UTC(2026, 11, 31, h + 3, m); // hora local de Brasília no dia 31/12

// ---- parseQuiet
assert.equal(parseQuiet(null), null);
assert.deepEqual(parseQuiet({ from: 1380, to: 420 }), { from: 1380, to: 420 });
assert.deepEqual(parseQuiet({ from: 0, to: 1439, extra: 1 }), { from: 0, to: 1439 }, "campo extra é ignorado");
for (const bad of [undefined, "x", 5, [], {}, { from: 1 }, { to: 1 }, { from: 5, to: 5 }, { from: -1, to: 5 }, { from: 0, to: 1440 }, { from: 1.5, to: 5 }, { from: "10", to: 20 }, { from: NaN, to: 1 }]) {
  assert.equal(typeof parseQuiet(bad), "string", JSON.stringify(bad));
}

// ---- isQuietAt: faixa no mesmo dia (09:00 a 17:00)
const day = { from: 9 * 60, to: 17 * 60 };
assert.equal(isQuietAt(day, at(8, 59)), false);
assert.equal(isQuietAt(day, at(9, 0)), true, "o início vale");
assert.equal(isQuietAt(day, at(12)), true);
assert.equal(isQuietAt(day, at(16, 59)), true);
assert.equal(isQuietAt(day, at(17, 0)), false, "o fim já não vale");
// ---- passando da meia-noite (23:00 a 07:00)
const night = { from: 23 * 60, to: 7 * 60 };
assert.equal(isQuietAt(night, at(22, 59)), false);
assert.equal(isQuietAt(night, at(23, 0)), true);
assert.equal(isQuietAt(night, at(0, 0)), true);
assert.equal(isQuietAt(night, at(3, 30)), true);
assert.equal(isQuietAt(night, at(6, 59)), true);
assert.equal(isQuietAt(night, at(7, 0)), false);
assert.equal(isQuietAt(night, at(15)), false);
// fuso: 02:30 UTC é 23:30 do dia anterior em Brasília (dentro); 10:30 UTC é 07:30 (fora)
assert.equal(isQuietAt(night, Date.UTC(2026, 11, 31, 2, 30)), true, "usa o horário de Brasília, não o UTC");
assert.equal(isQuietAt(night, Date.UTC(2026, 11, 31, 10, 30)), false);
assert.equal(isQuietAt(undefined, at(3)), false);
assert.equal(isQuietAt(null, at(3)), false);

// ---- rota
let r = await N("GET", A); assert.equal(r.body.prefs.quiet, undefined, "começa desligado");
r = await N("PUT", A, { quiet: { from: 1380, to: 420 } }); assert.equal(r.statusCode, 200); assert.deepEqual(r.body.prefs.quiet, { from: 1380, to: 420 });
assert.deepEqual((await N("GET", A)).body.prefs.quiet, { from: 1380, to: 420 });
assert.equal((await N("GET", B)).body.prefs.quiet, undefined, "cada conta tem o seu");
// mexer em outra preferência não apaga o horário
r = await N("PUT", A, { dm: "none" }); assert.deepEqual(r.body.prefs.quiet, { from: 1380, to: 420 }, "outra mudança mantém o horário"); assert.equal(r.body.prefs.dm, "none");
r = await N("PUT", A, { dm: "all" });
// inválido: 400 e nada muda
for (const bad of [{ from: 5, to: 5 }, { from: 0, to: 2000 }, "x", { from: 1 }]) { r = await N("PUT", A, { quiet: bad }); assert.equal(r.statusCode, 400, JSON.stringify(bad)); }
assert.deepEqual((await N("GET", A)).body.prefs.quiet, { from: 1380, to: 420 }, "inválido não troca");
// desligar
r = await N("PUT", A, { quiet: null }); assert.equal(r.statusCode, 200); assert.equal(r.body.prefs.quiet, undefined);
assert.equal(db.get().users.find((u) => u.id === ana.id).notify.quiet, undefined, "o campo some do banco");

// ---- o aviso com o app fechado respeita a faixa
await createGroup(db, ana.id, "Nave");
const grp = db.get().groups.find((x) => x.ownerId === ana.id);
grp.memberIds.push(bia.id);
const bu = db.get().users.find((u) => u.id === bia.id); bu.nativePush = [{ kind: "fcm", token: "t".repeat(40), createdAt: 1 }];
const sent = []; let now = at(23, 30);
const deps = { db, keys: null, isOnline: () => false, sendNative: async (_d, p) => (sent.push(p), "ok"), now: () => now };
const msg = { channelId: grp.channels[0].id, authorId: ana.id, authorName: "Ana", body: "oi @Bia", mentions: [{ id: bia.id }] };
await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 1, "sem horário silencioso, recebe");
await N("PUT", B, { quiet: { from: 23 * 60, to: 7 * 60 } });
await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 1, "dentro da faixa: nem menção chega");
now = at(7, 0); await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 2, "acabou a faixa: volta a receber");
now = at(12); await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 3, "fora da faixa");
now = at(2); await N("PUT", B, { quiet: null }); await pushNewMessage(deps, msg, [bia.id]); assert.equal(sent.length, 4, "desligado, recebe de madrugada");

// ---- ritmo: 30 mudanças por minuto
let last; for (let i = 0; i < 35; i++) last = await N("PUT", A, { quiet: { from: 60, to: 120 + i } });
assert.equal(last.statusCode, 429);
console.log("routes53 ok");
