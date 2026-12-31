// Avisar antes de fechar a aba durante a chamada (client/src/lib/call/leaveGuard.ts + hooks/useLeaveGuard.ts + RoomPage + JoinMutedSection).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
const prelude = "const useSyncExternalStore = (sub, snap) => snap();\n";
const js = ts.transpileModule(prelude + (await read("lib/call/leaveGuard.ts")).replace(/^import .*$/gm, ""), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const load = (tag) => import("data:text/javascript;base64," + Buffer.from(js + "\n//" + tag).toString("base64"));
const m = await load("a");

// padrão: ligado
assert.equal(m.parseConfirmLeave(null), true); assert.equal(m.parseConfirmLeave(undefined), true); assert.equal(m.parseConfirmLeave(""), true); assert.equal(m.parseConfirmLeave("1"), true); assert.equal(m.parseConfirmLeave("lixo"), true);
assert.equal(m.parseConfirmLeave("0"), false, "só 0 desliga");
assert.equal(m.confirmLeaveSnapshot(), true); assert.equal(m.useConfirmLeave(), true);
// shouldGuardUnload
assert.equal(m.shouldGuardUnload(true, false), true, "navegador, ligado");
assert.equal(m.shouldGuardUnload(false, false), false, "desligado pela pessoa");
assert.equal(m.shouldGuardUnload(true, true), false, "app de computador ou Android: nunca");
assert.equal(m.shouldGuardUnload(false, true), false);
// armazenamento
m.saveConfirmLeave(false);
assert.equal(m.confirmLeaveSnapshot(), false); assert.equal(store.get("discord-lite:confirm-leave"), "0", "chave com o prefixo de sempre");
assert.equal((await load("b")).confirmLeaveSnapshot(), false, "lembra");
m.saveConfirmLeave(true);
assert.equal(m.confirmLeaveSnapshot(), true); assert.equal(store.has("discord-lite:confirm-leave"), false, "ligado apaga a chave (é o padrão)");
assert.equal((await load("c")).confirmLeaveSnapshot(), true);
globalThis.localStorage = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } };
const m2 = await load("d"); assert.equal(m2.confirmLeaveSnapshot(), true, "sem armazenamento: padrão ligado"); m2.saveConfirmLeave(false); assert.equal(m2.confirmLeaveSnapshot(), false);
// blockUnload
const ev = { prevented: false, preventDefault() { this.prevented = true; }, returnValue: undefined };
m.blockUnload(ev); assert.equal(ev.prevented, true); assert.equal(ev.returnValue, "", "returnValue vazio: o Chrome exige para mostrar o aviso");

// ligação
const hook = await read("hooks/useLeaveGuard.ts");
assert.match(hook, /shouldGuardUnload\(enabled, isDesktopApp\(\) \|\| getAndroidBridge\(\) !== null\)/);
assert.match(hook, /addEventListener\("beforeunload", blockUnload\)/); assert.match(hook, /removeEventListener\("beforeunload", blockUnload\)/, "solta ao sair da sala");
const room = await read("pages/RoomPage.tsx"); assert.match(room, /useLeaveGuard\(\);/);
const section = await read("components/settings/JoinMutedSection.tsx");
assert.match(section, /checked=\{confirmLeave\}/); assert.match(section, /saveConfirmLeave\(e\.target\.checked\)/);
console.log("routes77 ok");
