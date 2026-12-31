import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore, getMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, readMessages } from "../.test-build/chat/chat.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { applySlashCommand, COMMANDS, COMMAND_LIMITS } from "../.test-build/chat/commands.js";
import { setChannelSlowmode, setMemberTimeout, resetSlowmodeMemory } from "../.test-build/groups/moderation.js";
import { setAutomodRule, resetAutomodMemory } from "../.test-build/groups/automod.js";

// ---------- função pura, com dados fixos ----------
const seq = (...vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const rep = (text, ...vals) => applySlashCommand(text, seq(...vals));
assert.deepEqual(rep("oi pessoal"), { kind: "none" });
assert.deepEqual(rep("/xyz abc"), { kind: "none" }, "comando desconhecido = texto");
assert.deepEqual(rep("/etc/hosts"), { kind: "none" });
assert.deepEqual(rep("meio /roll no meio"), { kind: "none" }, "só vale no começo");
assert.deepEqual(rep("//roll 2d6"), { kind: "replace", body: "/roll 2d6" }, "// escapa");
assert.equal(rep("/roll", 4).body, "🎲 rolou 1d6: 4");
assert.equal(rep("/ROLL", 4).body, "🎲 rolou 1d6: 4", "sem diferença de caixa");
assert.equal(rep("/roll 20", 17).body, "🎲 rolou 1d20: 17");
assert.equal(rep("/roll 2d6+3", 2, 5).body, "🎲 rolou 2d6+3: [2, 5] + 3 = 10");
assert.equal(rep("/roll 3d8 - 2", 1, 1, 1).body, "🎲 rolou 3d8-2: [1, 1, 1] - 2 = 1");
assert.equal(rep("/roll d20+5", 10).body, "🎲 rolou 1d20+5: [10] + 5 = 15");
for (const bad of ["/roll abc", "/roll 0d6", "/roll 21d6", "/roll 1d1", "/roll 1d1001", "/roll 1d6+1001", "/roll 2d", "/roll 1d6; drop", "/roll 99999"]) assert.equal(rep(bad, 1).kind, "error", bad);
assert.equal(rep("/flip", 1).body, "🪙 deu cara"); assert.equal(rep("/flip", 2).body, "🪙 deu coroa");
assert.equal(rep("/escolher pizza | sushi | burger", 2).body, "🎯 escolhi: sushi (entre 3 opções)");
assert.equal(rep("/escolher a, b", 1).body, "🎯 escolhi: a (entre 2 opções)");
assert.equal(rep("/escolher cinema ou teatro", 2).body, "🎯 escolhi: teatro (entre 2 opções)");
assert.equal(rep("/escolher sozinho").kind, "error"); assert.equal(rep("/escolher").kind, "error");
assert.equal(rep(`/escolher ${Array.from({ length: 21 }, (_, i) => "o" + i).join("|")}`).kind, "error", "máx. 20 opções");
assert.equal(rep(`/escolher a|${"x".repeat(101)}`).kind, "error", "opção longa");
assert.equal(rep("/me dança sem parar").body, "* dança sem parar"); assert.equal(rep("/me").kind, "error");
assert.equal(rep("/shrug").body, "¯\\_(ツ)_/¯"); assert.equal(rep("/shrug sei lá").body, "sei lá ¯\\_(ツ)_/¯");
assert.equal(rep("/tableflip").body, "(╯°□°)╯︵ ┻━┻"); assert.equal(rep("/unflip ok").body, "ok ┬─┬ ノ( ゜-゜ノ)");
// o sorteio real fica dentro da faixa
const seen = new Set();
for (let i = 0; i < 400; i++) { const o = applySlashCommand("/roll 1d6"); const n = Number(/: (\d)$/.exec(o.body)[1]); assert.ok(n >= 1 && n <= 6); seen.add(n); }
assert.equal(seen.size, 6, "o dado real dá todos os lados");
const flips = new Set(); for (let i = 0; i < 60; i++) flips.add(applySlashCommand("/flip").body); assert.equal(flips.size, 2);

// ---------- paridade com o app ----------
const clientSrc = await readFile(new URL("../../client/src/lib/chat/commands.ts", import.meta.url), "utf8");
const clientNames = [...clientSrc.matchAll(/\{ name: "(\w+)", usage: "([^"]+)", description: "((?:[^"\\]|\\.)*)"/g)];
assert.deepEqual(clientNames.map((m) => m[1]), COMMANDS.map((c) => c.name), "mesma lista e mesma ordem");
assert.deepEqual(clientNames.map((m) => m[2]), COMMANDS.map((c) => c.usage), "mesmo uso");
for (const c of COMMANDS) assert.ok(applySlashCommand(`/${c.name} a | b`, seq(1)).kind !== "none", `${c.name} é reconhecido`);

// ---------- no chat de verdade: passa por todas as barreiras ----------
const dir = await mkdtemp(path.join(os.tmpdir(), "e33-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
for (const n of ["Olga", "Ana", "Dora"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A] = [au(U.Olga), au(U.Ana)];
const g = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g.channels[0].id;
const OLD = Date.now() - 10 * 86_400_000;
await db.update((d) => {
  const gr = d.groups.find((x) => x.id === g.id);
  for (const u of [U.Ana]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; }
  for (const u of d.users) u.createdAt = OLD;
});
const T = Date.now();
const post = (a, text, now = T) => postMessage(db, getMessageStore(), a, ch, text, undefined, undefined, now);
const last = async () => (await readMessages(db, getMessageStore(), A.subjectId, ch, {})).value.messages.at(-1);

let r = await post(A, "/roll 2d6+3");
assert.ok(r.ok, JSON.stringify(r));
assert.match(r.value.message.body, /^🎲 rolou 2d6\+3: \[\d, \d\] \+ 3 = \d+$/, "o servidor gravou o resultado, não o comando");
assert.equal(r.value.message.authorId, U.Ana.id, "o autor é quem pediu");
r = await post(A, "/roll banana"); assert.equal(r.ok, false); assert.equal(r.error, "bad-command"); assert.match(r.message, /\/roll/);
const total = (await readMessages(db, getMessageStore(), A.subjectId, ch, {})).value.messages.length;
assert.equal(total, 1, "comando inválido não grava nada");
r = await post(A, "/xyz"); assert.ok(r.ok); assert.equal(r.value.message.body, "/xyz");
r = await post(A, "//flip"); assert.ok(r.ok); assert.equal(r.value.message.body, "/flip");

// modo lento vale para o comando (não dá para rolar dados sem parar)
assert.ok((await setChannelSlowmode(db, U.Olga.id, g.id, ch, 30_000, T)).ok);
resetSlowmodeMemory();
assert.ok((await post(A, "/flip", T + 1)).ok, "primeira passa");
r = await post(A, "/flip", T + 2); assert.equal(r.error, "slowmode", "segunda barrada pelo modo lento");
assert.ok((await setChannelSlowmode(db, U.Olga.id, g.id, ch, 0, T)).ok);

// AutoMod olha o TEXTO FINAL: um comando que gera palavra proibida é barrado
assert.ok((await setAutomodRule(db, U.Olga.id, g.id, "words", { enabled: true, words: ["coroa"], action: "delete" }, T)).ok);
resetAutomodMemory();
let blocked = false;
for (let i = 0; i < 40 && !blocked; i++) { const x = await post(A, "/flip", T + 100_000 + i * 60_000); if (!x.ok) { blocked = true; assert.equal(x.error, "automod"); } }
assert.ok(blocked, "AutoMod barrou o resultado 'coroa'");
// e o texto digitado também vale: "/me coroa" vira "* coroa"
r = await post(A, "/me coroa", T + 9_000_000); assert.equal(r.error, "automod");

// timeout barra o comando
assert.ok((await setMemberTimeout(db, U.Olga.id, g.id, U.Ana.id, 5 * 60_000, null, T + 20_000_000)).ok);
r = await post(A, "/roll", T + 20_000_001); assert.equal(r.error, "timeout");

// quem não pode escrever não consegue nem testar o comando (sem pista do resultado)
r = await postMessage(db, getMessageStore(), au(U.Dora), ch, "/roll", undefined, undefined, T);
assert.equal(r.ok, false); assert.equal(r.error, "not-found", "não é membro: o canal 'não existe'");

// limites do texto: comando com argumento enorme é cortado pelo limite de caracteres antes de tudo
r = await post(O, "/me " + "a".repeat(2500)); assert.equal(r.error, "too-long");
console.log(JSON.stringify({ msg: "routes33 ok" }));
