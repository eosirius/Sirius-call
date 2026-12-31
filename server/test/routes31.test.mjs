import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { profileRouter } from "../.test-build/routes/profile.js";
import { recordMessage, currentStreak, dayKey } from "../.test-build/profile/activity.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e31-"));
const db = await initDatabase(dir);
const ana = await registerUser(db, "Ana", "senha-bem-longa-1");
const DAY = 24 * 3600_000;
const t0 = Date.UTC(2026, 11, 10, 15, 0); // meio da tarde em Brasília
const st = () => db.get().users.find((u) => u.id === ana.id).stats;

await recordMessage(db, ana.id, t0);
assert.equal(st().streak, 1); assert.equal(st().bestStreak, 1);
await recordMessage(db, ana.id, t0 + 1000);                       // mesmo dia: não muda
assert.equal(st().streak, 1); assert.equal(st().activeDays, 1);
await recordMessage(db, ana.id, t0 + DAY);                        // dia seguinte
assert.equal(st().streak, 2);
await recordMessage(db, ana.id, t0 + 2 * DAY);
assert.equal(st().streak, 3); assert.equal(st().bestStreak, 3);
await recordMessage(db, ana.id, t0 + 5 * DAY);                    // pulou dias: recomeça
assert.equal(st().streak, 1); assert.equal(st().bestStreak, 3, "melhor sequência fica");
assert.equal(st().activeDays, 4);

// leitura: hoje/ontem valem, depois zera
assert.equal(currentStreak(st(), t0 + 5 * DAY), 1);
assert.equal(currentStreak(st(), t0 + 6 * DAY), 1, "ainda dá tempo de continuar amanhã");
assert.equal(currentStreak(st(), t0 + 7 * DAY), 0, "dois dias sem usar zera");
assert.equal(currentStreak(undefined, t0), 0);
assert.equal(currentStreak({ callSeconds: 0, streamSeconds: 0, watchSeconds: 0, messages: 0, activeDays: 0, lastDay: "" }, t0), 0);
// conta antiga sem o campo: lastDay ontem -> vira 2 ao usar hoje
await db.update((d) => { const u = d.users.find((x) => x.id === ana.id); u.stats = { callSeconds: 0, streamSeconds: 0, watchSeconds: 0, messages: 0, activeDays: 5, lastDay: dayKey(t0 + 9 * DAY) }; });
assert.equal(currentStreak(st(), t0 + 9 * DAY), 1);
await recordMessage(db, ana.id, t0 + 10 * DAY);
assert.equal(st().streak, 2);

// rota de coleção
const route = profileRouter.routes.find((r) => r.method === "GET" && r.path === "/collection");
const res = await new Promise((resolve, reject) => { const o = { statusCode: 200 }; o.status = (c) => ((o.statusCode = c), o); o.json = (b) => ((o.body = b), resolve(o)); let i = 0; const req = { auth: { kind: "user", subjectId: ana.id, displayName: "Ana" }, params: {}, body: {}, query: {} }; const next = (e) => { if (e) return reject(e); const h = route.handlers[i++]; if (h) Promise.resolve(h(req, o, next)).catch(reject); }; next(); });
assert.equal(typeof res.body.stats.streak, "number");
assert.equal(typeof res.body.stats.bestStreak, "number");
assert.ok(res.body.stats.bestStreak >= res.body.stats.streak);
console.log("routes31 ok");
