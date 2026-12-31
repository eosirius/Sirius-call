// "/aniversarios" (profile/birthday.ts: daysUntil, upcomingBirthdays, birthdaysNotice; chat/commands.ts; POST /api/chat/:canal/messages).
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { readMessages } from "../.test-build/chat/chat.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { daysUntil, upcomingBirthdays, birthdaysNotice, UPCOMING_BIRTHDAYS_MAX } from "../.test-build/profile/birthday.js";
import { applySlashCommand, isBirthdaysCommand, COMMANDS } from "../.test-build/chat/commands.js";
import { chatRouter } from "../.test-build/routes/chat.js";

// Relógio em Brasília (UTC-3 fixo): 31/12/2026, 12:00.
const brt = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h + 3, mi);
const NOW = brt(2026, 12, 31, 12, 0);

// ---- daysUntil
assert.equal(daysUntil({ day: 31, month: 12 }, NOW), 0);
assert.equal(daysUntil({ day: 31, month: 12 }, brt(2026, 12, 31, 0, 0)), 0, "hoje, 00:00 em Brasília");
assert.equal(daysUntil({ day: 31, month: 12 }, brt(2026, 12, 31, 23, 59)), 0, "hoje, 23:59 em Brasília");
assert.equal(daysUntil({ day: 1, month: 1 }, NOW), 1, "virada de ano");
assert.equal(daysUntil({ day: 30, month: 12 }, NOW), 364, "ontem: só ano que vem");
assert.equal(daysUntil({ day: 15, month: 3 }, NOW), 74);
// o dia vale em Brasília, não em UTC: 31/12 23:00 em Brasília já é 01/01 02:00 UTC
assert.equal(daysUntil({ day: 31, month: 12 }, Date.UTC(2027, 0, 1, 2, 0)), 0, "ainda é 31/12 em Brasília");
assert.equal(daysUntil({ day: 1, month: 1 }, Date.UTC(2027, 0, 1, 2, 0)), 1, "1º de janeiro só chega às 00:00 de Brasília");
assert.equal(daysUntil({ day: 1, month: 1 }, Date.UTC(2027, 0, 1, 3, 0)), 0);
// 29 de fevereiro
assert.equal(daysUntil({ day: 29, month: 2 }, brt(2026, 2, 28, 12)), 0, "ano comum: comemora em 28/02");
assert.equal(daysUntil({ day: 29, month: 2 }, brt(2028, 2, 28, 12)), 1);
assert.equal(daysUntil({ day: 29, month: 2 }, brt(2028, 2, 29, 12)), 0);
assert.equal(daysUntil({ day: 29, month: 2 }, brt(2028, 3, 1, 12)), 364, "depois, o próximo é 28/02/2029");
assert.equal(daysUntil({ day: 29, month: 2 }, NOW), 59, "de 31/12/2026 até 28/02/2027");
assert.equal(daysUntil({ day: 29, month: 2 }, brt(2027, 12, 31, 12)), 60, "de 31/12/2027 até 29/02/2028");
assert.equal(daysUntil({ day: 29, month: 2 }, brt(2100, 2, 28, 12)), 0, "2100 não é bissexto");
assert.equal(daysUntil({ day: 29, month: 2 }, brt(2000, 2, 29, 12)), 0, "2000 é bissexto");

// ---- comando
assert.equal(isBirthdaysCommand("/aniversarios"), true); assert.equal(isBirthdaysCommand("  /ANIVERSARIOS  "), true); assert.equal(isBirthdaysCommand("/aniversários"), true, "com acento também");
assert.equal(isBirthdaysCommand("/aniversarios x"), false); assert.equal(isBirthdaysCommand("//aniversarios"), false); assert.equal(isBirthdaysCommand("/aniversario"), false); assert.equal(isBirthdaysCommand("aniversarios"), false);
assert.equal(applySlashCommand("/aniversarios").kind, "error", "a lista é atendida pela rota");
assert.ok(COMMANDS.some((c) => c.name === "aniversarios" && c.usage === "/aniversarios"));

// ---- birthdaysNotice
assert.match(birthdaysNotice([]), /Ninguém das suas constelações contou o aniversário/);
assert.equal(
  birthdaysNotice([
    { id: "1", name: "Ana", day: 31, month: 12, days: 0 },
    { id: "2", name: "Bia", day: 1, month: 1, days: 1 },
    { id: "3", name: "Caio", day: 15, month: 3, days: 74 },
  ]),
  "Próximos aniversários — Ana: hoje 🎂 · Bia: amanhã · Caio: em 74 dias (15 de março)"
);

// ---- upcomingBirthdays
const dir = await mkdtemp(path.join(os.tmpdir(), "e71-"));
const db = await initDatabase(dir);
const store = await openFileMessageStore(dir); setMessageStore(store);
for (const n of ["Olga", "Ana", "Bia", "Caio", "Dora", "Eli", "Fora"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A, F] = [au(U.Olga), au(U.Ana), au(U.Fora)];
const g1 = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g1.channels[0].id;
const g2 = (await createGroup(db, U.Olga.id, "Outra")).value;
await db.update((d) => {
  const a = d.groups.find((q) => q.id === g1.id), b = d.groups.find((q) => q.id === g2.id);
  for (const u of [U.Ana, U.Bia, U.Caio, U.Dora]) a.memberIds.push(u.id);
  for (const u of [U.Ana, U.Eli]) b.memberIds.push(u.id);
  U.Ana.birthday = { day: 1, month: 1 }; U.Bia.birthday = { day: 31, month: 12 }; U.Caio.birthday = { day: 15, month: 3 };
  U.Eli.birthday = { day: 2, month: 1 }; U.Fora.birthday = { day: 31, month: 12 }; U.Olga.birthday = { day: 31, month: 12 };
  // Dora: valor guardado estragado; Eli só está na segunda constelação
  U.Dora.birthday = { day: 31, month: 2 };
  a.nicknames = { [U.Caio.id]: "Cacá" };
  b.nicknames = { [U.Ana.id]: "Aninha" };
});
let list = upcomingBirthdays(db, U.Olga.id, NOW);
assert.deepEqual(list.map((b) => [b.name, b.days]), [["Bia", 0], ["Ana", 1], ["Eli", 2], ["Cacá", 74]], "do mais perto ao mais longe; apelido da constelação; sem a própria pessoa, sem dado inválido");
assert.equal(list.some((b) => b.id === U.Olga.id), false, "nunca a própria pessoa");
assert.equal(list.some((b) => b.id === U.Fora.id), false, "quem não divide constelação não aparece");
assert.equal(list.some((b) => b.id === U.Dora.id), false, "31/02 não existe");
assert.equal(list.filter((b) => b.id === U.Ana.id).length, 1, "em duas constelações, aparece uma vez");
assert.equal(list.find((b) => b.id === U.Ana.id).name, "Ana", "usa o nome da primeira constelação");
assert.deepEqual(upcomingBirthdays(db, U.Ana.id, NOW).map((b) => [b.name, b.days]), [["Bia", 0], ["Olga", 0], ["Eli", 2], ["Cacá", 74]], "cada um vê o seu círculo (Olga aparece para a Ana, a Ana não aparece para si)");
assert.deepEqual(upcomingBirthdays(db, U.Fora.id, NOW), [], "sem constelação, nada");
assert.deepEqual(upcomingBirthdays(db, "ninguem", NOW), []);
assert.equal(upcomingBirthdays(db, U.Olga.id, NOW, 2).length, 2, "limite");
assert.deepEqual(upcomingBirthdays(db, U.Olga.id, NOW, 0), []); assert.deepEqual(upcomingBirthdays(db, U.Olga.id, NOW, -3), []);
assert.equal(UPCOMING_BIRTHDAYS_MAX, 8);
// empate no mesmo dia: por nome
await db.update(() => { U.Caio.birthday = { day: 31, month: 12 }; });
assert.deepEqual(upcomingBirthdays(db, U.Olga.id, NOW).slice(0, 2).map((b) => b.name), ["Bia", "Cacá"].sort((a, b) => a.localeCompare(b, "pt-BR")), "empate: ordem alfabética");
await db.update(() => { U.Caio.birthday = { day: 15, month: 3 }; });
// convidado e conta sumida
await db.update((d) => { d.groups.find((q) => q.id === g1.id).memberIds.push("gst_aaaaaaaaaaaaaaaa", "id-que-nao-existe"); });
assert.equal(upcomingBirthdays(db, U.Olga.id, NOW).length, 4, "convidado e conta inexistente são ignorados");

// ---- pela rota
async function call(p, { params = {}, body, auth } = {}) {
  const route = chatRouter.routes.find((q) => q.method === "POST" && q.path === p); assert.ok(route);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.set = (k, v) => ((res.headers[k] = v), res); res.end = () => res;
  const req = { params, body, auth, headers: {}, query: {}, ip: "1.1.1.1" };
  return new Promise((resolve, reject) => { res.json = (v) => ((res.body = v), resolve(res), res); Promise.resolve(route.handlers.at(-1)(req, res, (er) => (er ? reject(er) : resolve(res)))).catch(reject); });
}
const count = async () => (await readMessages(db, store, O.subjectId, ch, {})).value.messages.length;
const before = await count();
let h = await call("/:channelId/messages", { params: { channelId: ch }, body: { body: "/aniversarios" }, auth: O });
assert.equal(h.statusCode, 200, JSON.stringify(h.body)); assert.equal(h.body.command.kind, "info"); assert.equal(h.body.command.ok, true);
assert.match(h.body.command.notice, /^Próximos aniversários — /);
assert.match(h.body.command.notice, /Ana: amanhã/); assert.match(h.body.command.notice, /Cacá: em 74 dias \(15 de março\)/);
assert.equal(await count(), before, "/aniversarios não vira mensagem");
h = await call("/:channelId/messages", { params: { channelId: ch }, body: { body: "/aniversários" }, auth: O }); assert.equal(h.body.command.kind, "info", "com acento");
h = await call("/:channelId/messages", { params: { channelId: ch }, body: { body: "/aniversarios" }, auth: F }); assert.equal(h.statusCode, 404, "quem não está no canal não usa");
h = await call("/:channelId/messages", { params: { channelId: ch }, body: { body: "/aniversarios" }, auth: A });
assert.equal(h.statusCode, 200); assert.ok(!h.body.command.notice.includes("Ana:"), "a própria pessoa não se vê");
console.log("routes71 ok");
