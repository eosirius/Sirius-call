// "Tocados por último" no soundboard (client/src/lib/soundboard/recent.ts + components/call/Soundboard.tsx).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)) };
const VALID = new Set(["a", "b", "c", "d", "e"]);
const prelude = `const isBoardId = (v) => typeof v === "string" && ["a","b","c","d","e"].includes(v); const useSyncExternalStore = (sub, snap) => snap();\n`;
const src = prelude + (await readFile(new URL("lib/soundboard/recent.ts", CLIENT), "utf8")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const valid = (id) => VALID.has(id);

assert.equal(m.RECENT_MAX, 4);
// rememberSound
assert.deepEqual(m.rememberSound([], "a"), ["a"]);
assert.deepEqual(m.rememberSound(["a", "b"], "c"), ["c", "a", "b"], "o novo vai para a frente");
assert.deepEqual(m.rememberSound(["a", "b", "c"], "c"), ["c", "a", "b"], "repetido sobe sem duplicar");
assert.deepEqual(m.rememberSound(["a", "b", "c", "d"], "e"), ["e", "a", "b", "c"], "só os últimos 4");
assert.deepEqual(m.rememberSound(["a", "b", "c", "d"], "d"), ["d", "a", "b", "c"], "repetir o último não perde ninguém");
assert.deepEqual(m.rememberSound(["a", "b"], "c", 2), ["c", "a"], "limite pedido");
const original = ["a", "b"]; m.rememberSound(original, "c"); assert.deepEqual(original, ["a", "b"], "não mexe na lista de entrada");
// parseRecent
assert.deepEqual(m.parseRecent(["a", "b"], valid), ["a", "b"]);
assert.deepEqual(m.parseRecent("a", valid), [], "não é lista"); assert.deepEqual(m.parseRecent(null, valid), []); assert.deepEqual(m.parseRecent({ 0: "a" }, valid), []);
assert.deepEqual(m.parseRecent(["a", 7, null, "zzz", "b"], valid), ["a", "b"], "só ids válidos e texto");
assert.deepEqual(m.parseRecent(["a", "a", "b", "a"], valid), ["a", "b"], "sem repetir");
assert.deepEqual(m.parseRecent(["a", "b", "c", "d", "e"], valid), ["a", "b", "c", "d"], "no máximo 4");
assert.deepEqual(m.parseRecent(["x", "a", "b", "c", "d", "e"], valid), ["a", "b", "c", "d"], "inválido não ocupa vaga");
assert.deepEqual(m.parseRecent(["a", "b", "c"], valid, 2), ["a", "b"]);
// usableRecent
assert.deepEqual(m.usableRecent(["a", "b", "c"], (id) => id !== "b"), ["a", "c"], "trancado não aparece");
assert.deepEqual(m.usableRecent([], () => true), []);

// Estado do módulo + armazenamento
assert.deepEqual([...m.recentSnapshot()], []);
const first = m.recentSnapshot();
m.noteSoundPlayed("a"); m.noteSoundPlayed("b"); m.noteSoundPlayed("a");
assert.deepEqual([...m.recentSnapshot()], ["a", "b"]);
assert.notEqual(m.recentSnapshot(), first, "lista nova a cada mudança (o React percebe)");
assert.deepEqual(JSON.parse(store.get("discord-lite:soundboard-recent")), ["a", "b"], "gravou com o prefixo de sempre");
const before = m.recentSnapshot(); m.noteSoundPlayed("inexistente"); assert.equal(m.recentSnapshot(), before, "id desconhecido é ignorado");
assert.equal(store.get("discord-lite:soundboard-recent"), JSON.stringify(["a", "b"]));
assert.deepEqual([...m.useRecentSounds()], ["a", "b"]);
// Lê de volta (módulo novo, armazenamento já preenchido; lixo no armazenamento vira lista vazia)
store.set("discord-lite:soundboard-recent", JSON.stringify(["b", "zzz", "a"]));
const m2 = await import("data:text/javascript;base64," + Buffer.from(js + "\n//2").toString("base64"));
assert.deepEqual([...m2.recentSnapshot()], ["b", "a"]);
store.set("discord-lite:soundboard-recent", "{quebrado");
const m3 = await import("data:text/javascript;base64," + Buffer.from(js + "\n//3").toString("base64"));
assert.deepEqual([...m3.recentSnapshot()], []);
// Sem armazenamento: continua funcionando na memória
globalThis.localStorage = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); } };
const m4 = await import("data:text/javascript;base64," + Buffer.from(js + "\n//4").toString("base64"));
m4.noteSoundPlayed("c"); assert.deepEqual([...m4.recentSnapshot()], ["c"]);

// Ligação na tela
const ui = await readFile(new URL("components/call/Soundboard.tsx", CLIENT), "utf8");
assert.match(ui, /usableRecent\(recentIds, \(id\) => canUseSound\(id, unlocks\.unlocked\)\)/, "só os que posso tocar");
assert.match(ui, /function play\(sound: BoardSound\) \{\s*playBoard\(sound\.id\);\s*noteSoundPlayed\(sound\.id\);/, "tocar também guarda");
assert.equal((ui.match(/onPlay=\{\(\) => play\(sound\)\}/g) ?? []).length, 3, "recentes, básicos e de conquista passam por play");
assert.ok(!/onPlay=\{\(\) => playBoard/.test(ui), "nenhum botão toca sem guardar");
assert.match(ui, /recent\.length > 0 &&/, "sem recentes, a linha some");
console.log("routes68 ok");
