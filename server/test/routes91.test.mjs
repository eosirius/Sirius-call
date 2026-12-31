// Figurinhas recentes (client/src/lib/stickers/recent.ts + EmojiStickerPicker).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/stickers/recent.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const free = (id) => {
  if (typeof id !== "string") throw new Error("isFree só recebe texto (o catálogo usa startsWith)");
  return /^s:[a-z]+\d*$/.test(id);
};
assert.equal(m.RECENT_STICKERS_MAX, 12);
assert.equal(m.RECENT_STICKERS_KEY, "discord-lite:sticker-recent");

// cleanRecentStickers
assert.deepEqual(m.cleanRecentStickers(null, free), []);
assert.deepEqual(m.cleanRecentStickers("s:a", free), [], "texto solto não é lista");
assert.deepEqual(m.cleanRecentStickers({ 0: "s:a" }, free), []);
assert.deepEqual(m.cleanRecentStickers(["s:a", "s:b"], free), ["s:a", "s:b"]);
assert.deepEqual(m.cleanRecentStickers(["s:a", "s:a", "s:b", "s:a"], free), ["s:a", "s:b"], "sem repetir");
assert.deepEqual(m.cleanRecentStickers(["s:a", 5, null, { x: 1 }, "s:b"], free), ["s:a", "s:b"], "só textos");
assert.deepEqual(m.cleanRecentStickers(["s:a", "r:rara", "lixo", "s:b"], free), ["s:a", "s:b"], "só ids que ainda existem");
const long = Array.from({ length: 30 }, (_, i) => `s:x${i}`);
const cut = m.cleanRecentStickers(long, free);
assert.equal(cut.length, 12);
assert.deepEqual(cut, long.slice(0, 12), "fica com as mais novas (as primeiras)");
// ids repetidos antes do teto não gastam vaga
assert.deepEqual(m.cleanRecentStickers([...long.slice(0, 11), "s:x0", "s:x11", "s:x12"], free), long.slice(0, 12));

// withRecentSticker
assert.deepEqual(m.withRecentSticker([], "s:a", free), ["s:a"]);
assert.deepEqual(m.withRecentSticker(["s:a", "s:b"], "s:c", free), ["s:c", "s:a", "s:b"], "o novo vai na frente");
assert.deepEqual(m.withRecentSticker(["s:a", "s:b", "s:c"], "s:c", free), ["s:c", "s:a", "s:b"], "repetido sobe, sem duplicar");
assert.deepEqual(m.withRecentSticker(["s:a"], "r:rara", free), ["s:a"], "rara não entra");
assert.deepEqual(m.withRecentSticker(["s:a"], "", free), ["s:a"]);
const full = m.withRecentSticker(long.slice(0, 12), "s:novo", free);
assert.equal(full.length, 12);
assert.equal(full[0], "s:novo");
assert.equal(full[11], "s:x10", "a mais antiga sai");
const input = ["s:a"];
m.withRecentSticker(input, "s:b", free);
assert.deepEqual(input, ["s:a"], "não mexe na lista de entrada");
const same = m.withRecentSticker(input, "lixo", free);
assert.notEqual(same, input, "devolve uma cópia");

// armazenamento
const store = new Map();
globalThis.window = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)) } };
assert.deepEqual(m.loadRecentStickers(free), []);
assert.deepEqual(m.rememberSticker("s:a", free), ["s:a"]);
assert.deepEqual(m.rememberSticker("s:b", free), ["s:b", "s:a"]);
assert.deepEqual(m.rememberSticker("s:a", free), ["s:a", "s:b"]);
assert.equal(store.get("discord-lite:sticker-recent"), JSON.stringify(["s:a", "s:b"]));
assert.deepEqual(m.loadRecentStickers(free), ["s:a", "s:b"]);
assert.deepEqual(m.rememberSticker("r:rara", free), ["s:a", "s:b"], "rara não é guardada");
assert.deepEqual(m.loadRecentStickers((id) => id === "s:b"), ["s:b"], "figurinha que saiu do catálogo some");
store.set("discord-lite:sticker-recent", "{quebrado");
assert.deepEqual(m.loadRecentStickers(free), [], "guardado estragado");
assert.deepEqual(m.rememberSticker("s:z", free), ["s:z"], "e já se recupera");
globalThis.window = { localStorage: { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); } } };
assert.deepEqual(m.loadRecentStickers(free), []);
assert.deepEqual(m.rememberSticker("s:a", free), ["s:a"], "sem armazenamento não quebra");
delete globalThis.window;

// ligação
const picker = await read("components/chat/EmojiStickerPicker.tsx");
assert.match(picker, /parsed\?\.kind === "free" && !parsed\.legacy/, "só livres atuais");
assert.match(picker, /useState<Pack>\(\(\) => \(recent\.length > 0 \? "recentes" : "tudo"\)\)/);
assert.match(picker, /if \(pack === "recentes"\) return recent;/);
assert.match(picker, /\{recent\.length > 0 && \(/);
assert.match(picker, /setRecent\(rememberSticker\(id, isCurrentFree\)\);\s+onSticker\(id\);/, "lembra e depois envia");
assert.match(picker, /\}, \[pack, recent\]\);/);

console.log("routes91 ok");
