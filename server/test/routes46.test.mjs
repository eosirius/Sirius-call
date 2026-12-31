// Notas privadas sobre pessoas (friends/notes.ts + /api/friends/notes).
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { friendsRouter } from "../.test-build/routes/friends.js";
import { parseNote, NOTE_LIMITS } from "../.test-build/friends/notes.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e46-"));
const db = await initDatabase(dir);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [a, b, c] = [await mk("Alice"), await mk("Bruno"), await mk("Carla")];
const acct = (r) => ({ kind: "user", subjectId: r.id, displayName: r.username });
const [A, B] = [acct(a), acct(b)];
async function call(m, p, req) {
  const route = friendsRouter.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (x) => ((res.body = x), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const put = (who, id, text) => call("PUT", "/notes/:userId", { auth: who, params: { userId: id }, body: { text }, ip: "1.1.1.1" });
const list = (who) => call("GET", "/notes", { auth: who, params: {}, body: {}, ip: "1.1.1.1" });

// parse
assert.deepEqual(parseNote("  oi  "), { ok: true, text: "oi" });
assert.deepEqual(parseNote("   "), { ok: true, text: null });
assert.deepEqual(parseNote(null), { ok: true, text: null });
assert.equal(parseNote(5).ok, false);
assert.equal(parseNote("a".repeat(257)).ok, false);
assert.equal(parseNote("a".repeat(256)).ok, true);
assert.equal(parseNote("😀".repeat(256)).ok, true, "conta caracteres, não unidades UTF-16");
assert.equal(parseNote("a\u0000b\u0007c").text, "abc", "controles saem");
assert.equal(parseNote("linha1\nlinha2").text, "linha1\nlinha2", "quebra de linha fica");

// escrever, ler, trocar, apagar
let r = await put(A, b.id, "conheci no jogo");
assert.equal(r.statusCode, 200); assert.equal(r.body.text, "conheci no jogo");
r = await list(A);
assert.deepEqual(r.body.notes, { [b.id]: "conheci no jogo" });
assert.equal(r.body.limit, NOTE_LIMITS.text);
// PRIVACIDADE: a Bruno não vê nada, e a nota não está em nenhuma estrutura dele
r = await list(B);
assert.deepEqual(r.body.notes, {});
assert.equal(JSON.stringify(db.get().users.find((u) => u.id === b.id)).includes("conheci"), false);
// trocar
r = await put(A, b.id, "amigo do trabalho"); assert.equal(r.body.text, "amigo do trabalho");
assert.equal((await list(A)).body.notes[b.id], "amigo do trabalho");
// outra nota
await put(A, c.id, "prima");
assert.equal(Object.keys((await list(A)).body.notes).length, 2);
// apagar com vazio
r = await put(A, c.id, "   "); assert.equal(r.statusCode, 200); assert.equal(r.body.text, null);
assert.deepEqual(Object.keys((await list(A)).body.notes), [b.id]);
await put(A, b.id, null);
assert.equal(db.get().users.find((u) => u.id === a.id).notes, undefined, "sem notas, o campo some");

// erros
assert.equal((await put(A, a.id, "eu")).statusCode, 400, "sobre si mesmo");
assert.equal((await put(A, "usr_0000000000000000", "x")).statusCode, 404, "conta inexistente");
assert.equal((await put(A, "nao-e-id", "x")).statusCode, 404, "id mal formado");
assert.equal((await put(A, b.id, "a".repeat(300))).statusCode, 400);
assert.equal((await put(A, b.id, 123)).statusCode, 400);

// conta apagada: a nota some da lista e na próxima gravação
await put(A, c.id, "vai sumir");
await db.update((d) => { d.users = d.users.filter((u) => u.id !== c.id); });
assert.deepEqual((await list(A)).body.notes, {});
await put(A, b.id, "oi");
assert.equal(Object.keys(db.get().users.find((u) => u.id === a.id).notes).length, 1, "faxina na gravação");

// limite de 200 notas
await db.update((d) => {
  const u = d.users.find((x) => x.id === a.id); u.notes = {};
  for (let i = 0; i < NOTE_LIMITS.perUser; i++) { const id = `usr_${String(i).padStart(16, "0")}`; d.users.push({ ...d.users.find((x) => x.id === b.id), id, username: "n" + i, usernameKey: "n" + i }); u.notes[id] = "n"; }
});
r = await put(A, b.id, "nova"); assert.equal(r.statusCode, 409, "201ª nota recusada");
r = await put(A, "usr_0000000000000005", "troca"); assert.equal(r.statusCode, 200, "trocar uma existente é permitido");
r = await put(A, "usr_0000000000000005", null); assert.equal(r.statusCode, 200);
r = await put(A, b.id, "agora cabe"); assert.equal(r.statusCode, 200);

// limite de ritmo: 60/min
let last;
for (let i = 0; i < 70; i++) last = await put(B, a.id, "x" + i);
assert.equal(last.statusCode, 429);
console.log("routes46 ok");
