// Quem reagiu, ao passar o mouse numa reação (client/src/lib/chat/reactors.ts + MessageReactions + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/reactors.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const names = { a: "Ana", b: "Bia", c: "Caio", d: "Duda", e: "Eli" };
const nameOf = (id) => names[id] ?? null;
const L = (users, self = "eu", f = nameOf) => m.reactorsLabel("👍", users, self, f);

assert.equal(L(["a"]), "Ana reagiu com 👍");
assert.equal(L(["eu"]), "Você reagiu com 👍");
assert.equal(L(["a", "b"]), "Ana e Bia reagiram com 👍");
assert.equal(L(["a", "eu"]), "Você e Ana reagiram com 👍", "você aparece primeiro, mesmo reagindo depois");
assert.equal(L(["a", "b", "c"]), "Ana, Bia e Caio reagiram com 👍");
assert.equal(L(["a", "b", "eu"]), "Você, Ana e Bia reagiram com 👍");
assert.equal(L(["a", "b", "c", "d"]), "Ana, Bia, Caio e 1 pessoa reagiram com 👍", "mostra 3 nomes e conta o resto");
assert.equal(L(["a", "b", "c", "d", "e"]), "Ana, Bia, Caio e 2 pessoas reagiram com 👍");
assert.equal(L(["eu", "a", "b", "c", "d"]), "Você, Ana, Bia e 2 pessoas reagiram com 👍");
// nomes desconhecidos entram na conta de "pessoas"
assert.equal(L(["x"]), "1 pessoa reagiu com 👍");
assert.equal(L(["x", "y", "z"]), "3 pessoas reagiram com 👍");
assert.equal(L(["a", "x"]), "Ana e 1 pessoa reagiram com 👍");
assert.equal(L(["eu", "x"]), "Você e 1 pessoa reagiram com 👍");
assert.equal(L(["eu", "x", "y"]), "Você e 2 pessoas reagiram com 👍");
assert.equal(L(["a", "b", "c", "x"]), "Ana, Bia, Caio e 1 pessoa reagiram com 👍");
assert.equal(L(["a", "b", "c", "x", "d"]), "Ana, Bia, Caio e 2 pessoas reagiram com 👍", "desconhecido + excedente somam");
// sem lista de nomes nenhuma
assert.equal(L(["a", "b"], "eu", () => null), "2 pessoas reagiram com 👍");
assert.equal(L(["a", "eu"], "eu", () => null), "Você e 1 pessoa reagiram com 👍");
// nome vazio ou só espaço vale como desconhecido; espaços sobrando saem
assert.equal(L(["a"], "eu", () => "   "), "1 pessoa reagiu com 👍");
assert.equal(L(["a"], "eu", () => ""), "1 pessoa reagiu com 👍");
assert.equal(L(["a"], "eu", () => "  Ana  "), "Ana reagiu com 👍");
// o próprio nome nunca é buscado (você é você)
let asked = [];
L(["eu", "a"], "eu", (id) => { asked.push(id); return names[id] ?? null; });
assert.deepEqual(asked, ["a"], "não pede o nome de si mesmo");
// sem ninguém: não quebra
assert.equal(L([]), "Ninguém reagiu com 👍", "lista vazia: não deveria acontecer, mas não quebra");
assert.equal(m.REACTORS_SHOWN, 3);
assert.equal(m.reactorsLabel("❤️", ["a"], "eu", nameOf), "Ana reagiu com ❤️", "o emoji vai no fim");

// ---- ligação
const rx = await read("components/chat/MessageReactions.tsx");
assert.match(rx, /title=\{reactorsLabel\(r\.emoji, r\.users, selfId, nameOf \?\? \(\(\) => null\)\)\}/);
assert.match(rx, /onMouseEnter=\{onInspect\}/);
assert.match(rx, /onFocus=\{onInspect\}/, "quem usa teclado também vê");
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /useMentionCandidates\(group\?\.id, selfId, namesWanted\)/, "só pede a lista depois do primeiro mouse em cima");
assert.match(panel, /onInspect=\{\(\) => setNamesWanted\(true\)\}/);
assert.match(panel, /id === message\.authorId \? message\.authorName : null/, "o autor da mensagem é conhecido mesmo sem a lista");

console.log("routes84 ok");
