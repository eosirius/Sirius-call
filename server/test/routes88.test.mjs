// A bolinha do botão @ (client/src/lib/chat/mentionsSeen.ts + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/mentionsSeen.ts")).replace(/^import .*$/gm, "");
const js = "const useSyncExternalStore = (sub, snap) => snap();\n" + ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const load = (tag) => import("data:text/javascript;base64," + Buffer.from(js + "\n//" + tag).toString("base64"));

const NOW = 1_800_000_000_000;
let m = await load("a");
// parseSeenAt
assert.equal(m.parseSeenAt("1700000000000", NOW), 1700000000000);
assert.equal(m.parseSeenAt("0", NOW), 0);
assert.equal(m.parseSeenAt(null, NOW), 0);
assert.equal(m.parseSeenAt(undefined, NOW), 0);
assert.equal(m.parseSeenAt(1700000000000, NOW), 0, "só texto");
assert.equal(m.parseSeenAt("-5", NOW), 0);
assert.equal(m.parseSeenAt("1.5", NOW), 0);
assert.equal(m.parseSeenAt("abc", NOW), 0);
assert.equal(m.parseSeenAt("", NOW), 0);
assert.equal(m.parseSeenAt("9".repeat(16), NOW), 0, "número gigante");
assert.equal(m.parseSeenAt(String(NOW + 30_000), NOW), NOW + 30_000, "relógio um pouco adiantado vale");
assert.equal(m.parseSeenAt(String(NOW + 120_000), NOW), 0, "no futuro não vale (esconderia menções novas)");
// initialSeenAt: primeira vez = agora
assert.equal(m.initialSeenAt(null, NOW), NOW);
assert.equal(m.initialSeenAt(undefined, NOW), NOW);
assert.equal(m.initialSeenAt("1700000000000", NOW), 1700000000000);
assert.equal(m.initialSeenAt("lixo", NOW), 0, "valor estragado: tudo é novo");

// hasNewMention
const msg = (createdAt, authorId, ids) => ({ createdAt, authorId, mentions: ids.map((id) => ({ id })) });
assert.equal(m.hasNewMention([], "eu", 0), false);
assert.equal(m.hasNewMention([msg(10, "ana", ["eu"])], "eu", 5), true);
assert.equal(m.hasNewMention([msg(10, "ana", ["eu"])], "eu", 10), false, "igual ao visto: já vista");
assert.equal(m.hasNewMention([msg(10, "ana", ["eu"])], "eu", 11), false);
assert.equal(m.hasNewMention([msg(10, "ana", ["bia"])], "eu", 0), false, "citou outra pessoa");
assert.equal(m.hasNewMention([msg(10, "eu", ["eu"])], "eu", 0), false, "minha própria mensagem");
assert.equal(m.hasNewMention([{ createdAt: 10, authorId: "ana" }], "eu", 0), false, "sem campo de menções");
assert.equal(m.hasNewMention([{ createdAt: 10, authorId: "ana", mentions: null }], "eu", 0), false);
assert.equal(m.hasNewMention([msg(1, "ana", ["eu"]), msg(20, "ana", ["bia"]), msg(30, "bia", ["ana", "eu"])], "eu", 5), true, "uma entre várias");
assert.equal(m.hasNewMention([msg(1, "ana", ["eu"]), msg(20, "ana", ["bia"])], "eu", 5), false, "a única que me cita é antiga");

// armazenamento: primeira vez grava "agora"; depois lembra; markMentionsSeen grava
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
const before = Date.now();
m = await load("b");
const first = m.mentionsSeenSnapshot();
assert.ok(first >= before && first <= Date.now(), "primeira vez = agora");
assert.equal(store.get("discord-lite:mentions-seen"), String(first), "e já fica guardado");
m.markMentionsSeen(first + 5000);
assert.equal(m.mentionsSeenSnapshot(), first + 5000);
assert.equal(store.get("discord-lite:mentions-seen"), String(first + 5000));
m = await load("c");
assert.equal(m.mentionsSeenSnapshot(), first + 5000, "outro carregamento lê o que foi guardado");
store.set("discord-lite:mentions-seen", "lixo");
m = await load("d");
assert.equal(m.mentionsSeenSnapshot(), 0, "guardado estragado: tudo é novo");
// armazenamento que quebra
globalThis.localStorage = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("bloqueado"); } };
m = await load("e");
assert.ok(m.mentionsSeenSnapshot() > 0, "sem armazenamento: usa agora");
m.markMentionsSeen(123);
assert.equal(m.mentionsSeenSnapshot(), 123, "e continua funcionando na memória");
delete globalThis.localStorage;

// ligação
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /if \(!mentionsOpen\) markMentionsSeen\(\);/, "abrir a caixa marca como vista");
assert.match(panel, /!mentionsOpen && hasNewMention\(messages, selfId, mentionsSeenAt\)/);
assert.match(panel, /aria-label="Menções novas"/);

console.log("routes88 ok");
