// Ctrl+K: comandos recentes primeiro (client/src/lib/commandRecents.ts + CommandPalette).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/commandRecents.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const load = (tag) => import("data:text/javascript;base64," + Buffer.from(js + "\n//" + tag).toString("base64"));
let m = await load("a");

assert.equal(m.RECENT_COMMANDS_KEY, "discord-lite:command-recents");
assert.equal(m.RECENT_COMMANDS_MAX, 5);

// cleanRecents
assert.deepEqual(m.cleanRecents(null), []);
assert.deepEqual(m.cleanRecents("a"), []);
assert.deepEqual(m.cleanRecents({ 0: "a" }), []);
assert.deepEqual(m.cleanRecents(["a", "b"]), ["a", "b"]);
assert.deepEqual(m.cleanRecents(["a", "a", "b", "a"]), ["a", "b"], "sem repetir");
assert.deepEqual(m.cleanRecents(["a", 3, null, {}, "", "b"]), ["a", "b"], "só textos não vazios");
assert.deepEqual(m.cleanRecents(["a".repeat(120)]), ["a".repeat(120)], "120 letras ainda vale");
assert.deepEqual(m.cleanRecents(["a".repeat(121), "b"]), ["b"], "121 não");
assert.deepEqual(m.cleanRecents(["1", "2", "3", "4", "5", "6", "7"]), ["1", "2", "3", "4", "5"], "no máximo 5, os mais novos (primeiros)");
assert.deepEqual(m.cleanRecents(["1", "1", "2", "3", "4", "5", "6"]), ["1", "2", "3", "4", "5"], "repetido não gasta vaga");

// withRecent
assert.deepEqual(m.withRecent([], "a"), ["a"]);
assert.deepEqual(m.withRecent(["a", "b"], "c"), ["c", "a", "b"]);
assert.deepEqual(m.withRecent(["a", "b", "c"], "c"), ["c", "a", "b"], "repetido sobe");
assert.deepEqual(m.withRecent(["1", "2", "3", "4", "5"], "6"), ["6", "1", "2", "3", "4"], "o mais antigo sai");
assert.deepEqual(m.withRecent(["a"], ""), ["a"], "id vazio não entra");
assert.deepEqual(m.withRecent(["a"], "x".repeat(121)), ["a"], "id enorme não entra");
const input = ["a"];
assert.notEqual(m.withRecent(input, ""), input, "devolve cópia");
m.withRecent(input, "b");
assert.deepEqual(input, ["a"], "não mexe na entrada");

// recentCommands
const cmd = (id, extra = {}) => ({ id, kind: "action", title: id, run() {}, ...extra });
const all = [cmd("a"), cmd("b"), cmd("c", { disabled: true }), cmd("d")];
assert.deepEqual(m.recentCommands(all, ["d", "a"]).map((c) => c.id), ["d", "a"], "na ordem de uso");
assert.deepEqual(m.recentCommands(all, ["x", "b"]).map((c) => c.id), ["b"], "comando que não existe mais some");
assert.deepEqual(m.recentCommands(all, ["c", "b"]).map((c) => c.id), ["b"], "desativado não entra");
assert.deepEqual(m.recentCommands(all, []), []);
assert.deepEqual(m.recentCommands([], ["a"]), []);

// armazenamento
const store = new Map();
globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)) } };
assert.deepEqual(m.loadRecents(), []);
m.rememberCommand("action:a");
m.rememberCommand("action:b");
m.rememberCommand("action:a");
assert.deepEqual(m.loadRecents(), ["action:a", "action:b"]);
assert.equal(store.get("discord-lite:command-recents"), JSON.stringify(["action:a", "action:b"]));
for (const id of ["1", "2", "3", "4", "5", "6"]) m.rememberCommand(id);
assert.deepEqual(m.loadRecents(), ["6", "5", "4", "3", "2"], "só 5");
store.set("discord-lite:command-recents", "{quebrado");
assert.deepEqual(m.loadRecents(), [], "guardado estragado");
m.rememberCommand("x");
assert.deepEqual(m.loadRecents(), ["x"], "e já se recupera");
globalThis.window = { localStorage: { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); } } };
assert.deepEqual(m.loadRecents(), []);
m.rememberCommand("y");
delete globalThis.window;

// ligação
const palette = await read("components/shell/CommandPalette.tsx");
assert.match(palette, /const recent = searching \? \[\] : recentCommands\(found, loadRecents\(\)\);/, "só recentes sem digitar");
assert.match(palette, /const localHits = searching \? found : \[\.\.\.recent, \.\.\.found\.filter\(\(c\) => !recentIds\.has\(c\.id\)\)\];/, "sem repetir");
assert.match(palette, /\? i === 0\s+\? "Recentes"\s+: null/, "o título da seção só no primeiro");
assert.match(palette, /i === recent\.length \|\| prev\.kind !== command\.kind/, "a seção depois dos recentes recomeça");
assert.match(palette, /if \(commands\.some\(\(c\) => c\.id === row\.id\)\) rememberCommand\(row\.id\);/, "só comandos, não mensagens nem pessoas");
assert.match(palette, /close\(\);\s+if \(commands\.some/, "lembra depois de fechar e antes de rodar");

console.log("routes99 ok");
