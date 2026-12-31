// "/quem [pergunta]" (chat/commands.ts + chat/pick.ts + postMessage).
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, readMessages } from "../.test-build/chat/chat.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { applySlashCommand, COMMANDS, COMMAND_LIMITS } from "../.test-build/chat/commands.js";
import { pickBody, pickCandidates, pickOne } from "../.test-build/chat/pick.js";

// ---- comando (puro)
assert.deepEqual(applySlashCommand("/quem"), { kind: "pick", question: "" });
assert.deepEqual(applySlashCommand("/quem paga a pizza?"), { kind: "pick", question: "paga a pizza?" });
assert.deepEqual(applySlashCommand("/QUEM   paga   a    pizza?  "), { kind: "pick", question: "paga a pizza?" }, "espaços arrumados");
assert.deepEqual(applySlashCommand("/quem a".padEnd(6 + COMMAND_LIMITS.maxQuestionChars, "a")).kind, "pick", "no limite");
assert.equal(applySlashCommand("/quem " + "a".repeat(COMMAND_LIMITS.maxQuestionChars + 1)).kind, "error", "passou do limite");
assert.equal(applySlashCommand("//quem").kind, "replace", "// escapa");
assert.ok(COMMANDS.some((c) => c.name === "quem" && c.usage === "/quem [pergunta]"));
assert.equal(COMMAND_LIMITS.maxQuestionChars, 100);
// emoji conta como 1 caractere
assert.equal(applySlashCommand("/quem " + "😀".repeat(COMMAND_LIMITS.maxQuestionChars)).kind, "pick", "100 emojis cabem");

// ---- pickBody / pickOne
assert.equal(pickBody("", "Ana"), "🎯 Sorteado: Ana");
assert.equal(pickBody("quem paga?", "Ana"), "🎯 quem paga? → Ana");
assert.equal(pickOne([]), null);
assert.equal(pickOne(["x"]), "x");
assert.equal(pickOne(["a", "b", "c"], () => 2), "c"); assert.equal(pickOne(["a", "b", "c"], () => 0), "a");
assert.equal(pickOne(["a", "b"], () => 5), null, "rng fora do alcance não inventa");
const seenReal = new Set(); for (let i = 0; i < 200; i++) seenReal.add(pickOne(["a", "b", "c"])); assert.equal(seenReal.size, 3, "o sorteio real chega a todos");

// ---- no chat
const dir = await mkdtemp(path.join(os.tmpdir(), "e75-"));
const db = await initDatabase(dir);
const store = await openFileMessageStore(dir); setMessageStore(store);
for (const n of ["Olga", "Ana", "Bia", "Caio"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A] = [au(U.Olga), au(U.Ana)];
const g = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g.channels[0].id;
await db.update((d) => {
  const gr = d.groups.find((q) => q.id === g.id);
  for (const u of [U.Ana, U.Bia]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; }
  gr.nicknames = { [U.Bia.id]: "Bibi" };
});
const names = new Set();
for (let i = 0; i < 120; i++) {
  const r = await postMessage(db, store, i % 2 ? A : O, ch, "/quem paga a pizza?", undefined, undefined, Date.now() + i * 20_000);
  assert.ok(r.ok, JSON.stringify(r));
  const m = r.value.message.body.match(/^🎯 paga a pizza\? → (.+)$/); assert.ok(m, r.value.message.body);
  names.add(m[1]);
}
assert.deepEqual([...names].sort(), ["Ana", "Bibi", "Olga"], "só quem está na constelação (Caio não), com o apelido, e todos aparecem");
let r = await postMessage(db, store, O, ch, "/quem", undefined, undefined, Date.now() + 10_000_000);
assert.ok(r.ok); assert.match(r.value.message.body, /^🎯 Sorteado: (Ana|Bibi|Olga)$/); assert.equal(r.value.message.authorId, U.Olga.id, "quem escreveu é o autor");
r = await postMessage(db, store, O, ch, "/quem " + "a".repeat(101), undefined, undefined, Date.now() + 11_000_000);
assert.equal(r.ok, false); assert.equal(r.error, "bad-command");
// não cria mensagem extra: 120 + 1
const all = (await readMessages(db, store, O.subjectId, ch, {})).value.messages;
assert.ok(all.some((m) => m.body.startsWith("🎯 ")));

// ---- pickCandidates
assert.deepEqual(pickCandidates(db, g.id, [U.Olga.id, U.Ana.id, U.Bia.id]).map((c) => c.name), ["Olga", "Ana", "Bibi"]);
assert.deepEqual(pickCandidates(db, g.id, [U.Ana.id, U.Ana.id]).map((c) => c.name), ["Ana"], "sem repetir");
assert.deepEqual(pickCandidates(db, g.id, ["id-que-nao-existe", U.Ana.id]).map((c) => c.name), ["Ana"], "conta que sumiu fica de fora");
assert.deepEqual(pickCandidates(db, null, [U.Bia.id, U.Ana.id]).map((c) => c.name), ["Bia", "Ana"], "conversa direta: nome da conta, sem apelido");
assert.deepEqual(pickCandidates(db, g.id, []), []);
await db.update((d) => { d.sessions.push({ subjectId: "gst_aaaaaaaaaaaaaaaa", displayName: "Visita", tokenHash: "x", createdAt: 1, expiresAt: Date.now() + 1e9 }); });
assert.deepEqual(pickCandidates(db, g.id, ["gst_aaaaaaaaaaaaaaaa"]).map((c) => c.name), ["Visita"], "convidado também");
console.log("routes75 ok");
