// Alt+↑ / Alt+↓ trocam de canal (client/src/lib/channelShortcut.ts, lib/channels.ts chatOrder/neighborChannel, hooks/useChannelSwitchShortcut.ts, AppFrame).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const tr = (code) => ts.transpileModule(code.replace(/^import .*$/gm, ""), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const imp = (js) => import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const sc = await imp(tr(await read("lib/channelShortcut.ts")));
// lib/channels.ts: só as funções puras de que o teste precisa (o arquivo importa só tipos)
const ch = await imp(tr(await read("lib/channels.ts")));

// ---- channelSwitchRequest
const key = (extra = {}) => ({ key: "ArrowDown", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, isComposing: false, ...extra });
const req = (e, typing = false, mac = false) => sc.channelSwitchRequest(e, typing, mac);
assert.deepEqual(req(key()), { direction: 1, unreadOnly: false });
assert.deepEqual(req(key({ key: "ArrowUp" })), { direction: -1, unreadOnly: false });
assert.deepEqual(req(key({ shiftKey: true })), { direction: 1, unreadOnly: true }, "Alt+Shift: só não lidas");
assert.deepEqual(req(key({ key: "ArrowUp", shiftKey: true })), { direction: -1, unreadOnly: true });
assert.equal(req(key({ altKey: false })), null, "sem Alt não é o atalho");
assert.equal(req(key({ altKey: false, shiftKey: true })), null);
for (const mod of ["ctrlKey", "metaKey"]) { assert.equal(req(key({ [mod]: true })), null, mod); assert.equal(req(key({ [mod]: true, shiftKey: true })), null, mod + "+shift"); }
assert.equal(req(key({ isComposing: true })), null);
assert.equal(req(key({ key: "ArrowLeft" })), null, "Alt+← é voltar do navegador");
assert.equal(req(key({ key: "ArrowRight" })), null);
assert.equal(req(key({ key: "a" })), null);
assert.deepEqual(req(key(), true, false), { direction: 1, unreadOnly: false }, "Windows/Linux: vale até digitando");
assert.equal(req(key(), true, true), null, "Mac digitando: Option+seta move o cursor");
assert.equal(req(key({ shiftKey: true }), true, true), null);
assert.deepEqual(req(key(), false, true), { direction: 1, unreadOnly: false }, "Mac fora de campo: vale");

// ---- chatOrder / neighborChannel
const c = (id, categoryId) => ({ id, name: id, ...(categoryId ? { categoryId } : {}) });
const group = { categories: [{ id: "k1", name: "Jogos" }, { id: "k2", name: "Vazia" }, { id: "k3", name: "Papo" }], channels: [c("a", "k1"), c("b"), c("c", "k3"), c("d", "k1"), c("e", "k-sumida"), c("f")] };
assert.deepEqual(ch.chatOrder(group).map((x) => x.id), ["b", "e", "f", "a", "d", "c"], "soltos primeiro (inclui categoria que não existe mais), depois cada categoria; categoria vazia some");
assert.deepEqual(ch.chatOrder(null), []); assert.deepEqual(ch.chatOrder(undefined), []);
assert.deepEqual(ch.chatOrder({ categories: undefined, channels: [c("x"), c("y")] }).map((x) => x.id), ["x", "y"], "sem categorias");
const order = ch.chatOrder(group);
const id = (x) => x?.id ?? null;
assert.equal(id(ch.neighborChannel(order, "b", 1)), "e"); assert.equal(id(ch.neighborChannel(order, "e", -1)), "b");
assert.equal(id(ch.neighborChannel(order, "c", 1)), "b", "dá a volta no fim");
assert.equal(id(ch.neighborChannel(order, "b", -1)), "c", "dá a volta no começo");
assert.equal(id(ch.neighborChannel(order, null, 1)), "b", "sem canal aberto: próximo = primeiro");
assert.equal(id(ch.neighborChannel(order, null, -1)), "c", "sem canal aberto: anterior = último");
assert.equal(id(ch.neighborChannel(order, "dm:1:2", 1)), "b", "canal fora da lista (conversa direta)");
assert.equal(id(ch.neighborChannel(order, "dm:1:2", -1)), "c");
assert.equal(ch.neighborChannel([], "a", 1), null); assert.equal(ch.neighborChannel([], null, -1), null);
assert.equal(id(ch.neighborChannel([c("só")], "só", 1)), "só", "um canal só: fica nele"); assert.equal(id(ch.neighborChannel([c("só")], "só", -1)), "só");

// ---- neighborUnreadChannel
const U = (map) => (id) => map[id] ?? 0;
assert.equal(id(ch.neighborUnreadChannel(order, "b", 1, U({ f: 2, c: 1 }))), "f", "o próximo com não lidas, pulando os sem");
assert.equal(id(ch.neighborUnreadChannel(order, "f", -1, U({ e: 0, b: 3 }))), "b", "para trás pulando os sem");
assert.equal(id(ch.neighborUnreadChannel(order, "c", 1, U({ b: 1 }))), "b", "dá a volta");
assert.equal(id(ch.neighborUnreadChannel(order, "b", -1, U({ c: 4 }))), "c", "dá a volta para trás");
assert.equal(ch.neighborUnreadChannel(order, "b", 1, U({})), null, "ninguém com não lidas");
assert.equal(ch.neighborUnreadChannel(order, "b", 1, U({ b: 9 })), null, "o aberto não conta (só ele tem)");
assert.equal(id(ch.neighborUnreadChannel(order, "b", 1, U({ b: 9, d: 1 }))), "d", "o aberto é pulado mesmo com não lidas");
assert.equal(id(ch.neighborUnreadChannel(order, null, 1, U({ e: 1, c: 1 }))), "e", "sem canal aberto: a partir do primeiro");
assert.equal(id(ch.neighborUnreadChannel(order, null, -1, U({ e: 1, c: 1 }))), "c", "sem canal aberto, para trás: a partir do último");
assert.equal(id(ch.neighborUnreadChannel(order, "dm:1:2", 1, U({ b: 1 }))), "b", "conversa direta aberta");
assert.equal(id(ch.neighborUnreadChannel(order, "dm:1:2", -1, U({ b: 1, d: 1 }))), "d");
assert.equal(id(ch.neighborUnreadChannel(order, null, 1, U({ c: 1 }))), "c", "sem canal aberto: o último também é visto");
assert.equal(id(ch.neighborUnreadChannel(order, "dm:1:2", -1, U({ b: 1 }))), "b", "para trás, chega ao primeiro");
assert.equal(ch.neighborUnreadChannel([], "a", 1, () => 5), null);
assert.equal(id(ch.neighborUnreadChannel(order, "a", 1, U({ a: 1, b: 1 }))), "b", "ao lado");
assert.equal(id(ch.neighborUnreadChannel([c("x"), c("y")], "x", 1, U({ y: 1 }))), "y");
assert.equal(id(ch.neighborUnreadChannel([c("x"), c("y")], "x", -1, U({ y: 1 }))), "y", "com dois canais, os dois sentidos chegam ao outro");

// ---- ligação
const hook = await read("hooks/useChannelSwitchShortcut.ts");
assert.match(hook, /channelSwitchRequest\(e, isTypingTarget\(e\.target\), mac\)/); assert.match(hook, /e\.preventDefault\(\)/);
assert.match(hook, /document\.querySelector\('\[aria-modal="true"\]'\)\) return;/, "janela aberta por cima: não mexe");
assert.match(hook, /removeEventListener\("keydown", onKeyDown\)/, "solta o ouvinte");
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /const order = chatOrder\(chatChannel\?\.group \?\? viewed\);/);
assert.match(frame, /unreadOnly \? neighborUnreadChannel\(order, current, direction, \(id\) => chatStore\.getUnread\(id\)\) : neighborChannel\(order, current, direction\)/);
assert.match(frame, /if \(target\) openChat\(target\.id\)/);
const help = await read("components/help/ShortcutsHelp.tsx");
assert.match(help, /keys: \["Alt", "↑", "↓"\]/); assert.match(help, /keys: \["Alt", "Shift", "↑", "↓"\]/);
console.log("routes74 ok");
