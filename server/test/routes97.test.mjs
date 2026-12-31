// Tecla de enviar: Enter ou Ctrl/Cmd+Enter (client/src/lib/chat/sendKey.ts + ChatPanel + Configurações).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/sendKey.ts")).replace(/^import .*$/gm, "");
const js = "const useSyncExternalStore = (sub, snap) => snap();\n" + ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const load = (tag) => import("data:text/javascript;base64," + Buffer.from(js + "\n//" + tag).toString("base64"));

let store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
let m = await load("a");

assert.equal(m.SEND_MODE_KEY, "discord-lite:send-mode");
assert.equal(m.parseSendMode("ctrl"), "ctrl");
assert.equal(m.parseSendMode("enter"), "enter");
assert.equal(m.parseSendMode(null), "enter");
assert.equal(m.parseSendMode(undefined), "enter");
assert.equal(m.parseSendMode("CTRL"), "enter", "só o texto exato");
assert.equal(m.parseSendMode(""), "enter");

const k = (over) => ({ key: "Enter", shiftKey: false, ctrlKey: false, metaKey: false, ...over });
// modo Enter (padrão): igual ao de antes
assert.equal(m.sendsMessage(k({}), "enter"), true);
assert.equal(m.sendsMessage(k({ shiftKey: true }), "enter"), false, "Shift+Enter quebra a linha");
assert.equal(m.sendsMessage(k({ ctrlKey: true }), "enter"), true, "Ctrl+Enter também envia (como sempre foi)");
assert.equal(m.sendsMessage(k({ isComposing: true }), "enter"), false, "confirmando acento");
assert.equal(m.sendsMessage(k({ key: "a" }), "enter"), false);
assert.equal(m.sendsMessage(k({ key: "Tab" }), "enter"), false);
// modo Ctrl+Enter
assert.equal(m.sendsMessage(k({}), "ctrl"), false, "Enter só quebra a linha");
assert.equal(m.sendsMessage(k({ ctrlKey: true }), "ctrl"), true);
assert.equal(m.sendsMessage(k({ metaKey: true }), "ctrl"), true, "Cmd no Mac");
assert.equal(m.sendsMessage(k({ ctrlKey: true, shiftKey: true }), "ctrl"), false, "Ctrl+Shift+Enter não");
assert.equal(m.sendsMessage(k({ shiftKey: true }), "ctrl"), false);
assert.equal(m.sendsMessage(k({ ctrlKey: true, isComposing: true }), "ctrl"), false);
assert.equal(m.sendsMessage(k({ ctrlKey: true, key: "a" }), "ctrl"), false);

// dica
assert.equal(m.sendHint("enter", false), "Enviar (Enter)");
assert.equal(m.sendHint("enter", true), "Enviar (Enter)");
assert.equal(m.sendHint("ctrl", false), "Enviar (Ctrl+Enter)");
assert.equal(m.sendHint("ctrl", true), "Enviar (Cmd+Enter)");

// armazenamento
assert.equal(m.sendModeSnapshot(), "enter");
m.saveSendMode("ctrl");
assert.equal(m.sendModeSnapshot(), "ctrl");
assert.equal(store.get("discord-lite:send-mode"), "ctrl");
m = await load("b");
assert.equal(m.sendModeSnapshot(), "ctrl", "lembra depois de recarregar");
m.saveSendMode("enter");
assert.equal(store.has("discord-lite:send-mode"), false, "o padrão não ocupa espaço");
store.set("discord-lite:send-mode", "lixo");
m = await load("c");
assert.equal(m.sendModeSnapshot(), "enter", "valor estragado vira o padrão");
globalThis.localStorage = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } };
m = await load("d");
assert.equal(m.sendModeSnapshot(), "enter");
m.saveSendMode("ctrl");
assert.equal(m.sendModeSnapshot(), "ctrl", "sem armazenamento vale na sessão");
delete globalThis.localStorage;

// ligação
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /const sendMode = useSendMode\(\);/);
assert.match(panel, /if \(sendsMessage\(e\.nativeEvent, sendMode\)\) \{\s+e\.preventDefault\(\);\s+void submit\(\);/);
assert.match(panel, /title=\{sendHint\(sendMode,/);
assert.match(panel, /if \(e\.key === "Enter" && !e\.shiftKey && !e\.nativeEvent\.isComposing\) \{/, "a edição no lugar continua com Enter salvando");
const section = await read("components/settings/SendKeySection.tsx");
assert.match(section, /onClick=\{\(\) => saveSendMode\(o\.id\)\}/);
assert.match(section, /aria-checked=\{active\}/);
const tab = await read("components/settings/AppearanceTab.tsx");
assert.match(tab, /<DensitySection \/>\s+<SendKeySection \/>/);

console.log("routes97 ok");
