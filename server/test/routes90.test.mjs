// "Silenciar os avisos enquanto eu transmito" (client/src/lib/notify/sharingQuiet.ts + lib/presence/self.ts + SharePerfMode).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const strip = (s) => s.replace(/^import .*$/gm, "");
const compile = (code) => ts.transpileModule(code, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;

const quietSrc = strip(await read("lib/notify/sharingQuiet.ts"));
const selfSrc = strip(await read("lib/presence/self.ts")).replace(/\bcurrent\b/g, "selfCurrent"); // os dois arquivos têm um `current` próprio
const prelude = `
const useSyncExternalStore = (sub, snap) => snap();
const getNotifyPrefs = () => ({ quiet: globalThis.__quiet });
const isQuietNow = (q) => !!q;
`;
const build = (tag) => import("data:text/javascript;base64," + Buffer.from(compile(prelude + quietSrc + "\n" + selfSrc) + "\n//" + tag).toString("base64"));

// regra pura
let store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
let m = await build("a");
assert.equal(m.parseQuietWhileSharing(null), true, "sem nada: ligado");
assert.equal(m.parseQuietWhileSharing(undefined), true);
assert.equal(m.parseQuietWhileSharing("0"), false);
assert.equal(m.parseQuietWhileSharing("1"), true);
assert.equal(m.parseQuietWhileSharing(""), true);
assert.equal(m.parseQuietWhileSharing(0), true, "só o texto \"0\" desliga");
assert.equal(m.silencedBySharing(true, true), true);
assert.equal(m.silencedBySharing(true, false), false, "opção desligada");
assert.equal(m.silencedBySharing(false, true), false, "não está transmitindo");
assert.equal(m.silencedBySharing(false, false), false);

// armazenamento
assert.equal(m.quietWhileSharingSnapshot(), true);
m.saveQuietWhileSharing(false);
assert.equal(m.quietWhileSharingSnapshot(), false);
assert.equal(store.get("discord-lite:quiet-while-sharing"), "0");
m.saveQuietWhileSharing(true);
assert.equal(m.quietWhileSharingSnapshot(), true);
assert.equal(store.has("discord-lite:quiet-while-sharing"), false, "padrão não ocupa espaço");
store.set("discord-lite:quiet-while-sharing", "0");
m = await build("b");
assert.equal(m.quietWhileSharingSnapshot(), false, "lê o que ficou guardado");
store = new Map();
globalThis.localStorage = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } };
m = await build("c");
assert.equal(m.quietWhileSharingSnapshot(), true, "sem armazenamento: padrão");
m.saveQuietWhileSharing(false);
assert.equal(m.quietWhileSharingSnapshot(), false, "e continua valendo na sessão");

// isDoNotDisturb junta as três razões
globalThis.__quiet = undefined;
m = await build("d");
assert.equal(m.isDoNotDisturb(), false, "nada ligado");
m.setSelfSharing(true);
assert.equal(m.isDoNotDisturb(), true, "transmitindo: silêncio");
m.saveQuietWhileSharing(false);
assert.equal(m.isDoNotDisturb(), false, "opção desligada: avisos tocam");
m.saveQuietWhileSharing(true);
m.setSelfSharing(false);
assert.equal(m.isDoNotDisturb(), false, "parou de transmitir: volta");
globalThis.__quiet = { from: 1, to: 2 };
assert.equal(m.isDoNotDisturb(), true, "horário silencioso continua valendo");
globalThis.__quiet = undefined;
m.setSelfPresence("dnd");
assert.equal(m.isDoNotDisturb(), true, "Não perturbar continua valendo");
m.setSelfPresence("online");
assert.equal(m.isDoNotDisturb(), false);
delete globalThis.localStorage;

// ligação
const perf = await read("components/SharePerfMode.tsx");
assert.match(perf, /setSelfSharing\(isScreenShareEnabled\);/);
assert.match(perf, /return \(\) => setSelfSharing\(false\);/, "ao sair da sala, volta a tocar");
assert.match(perf, /\[isScreenShareEnabled\]/);
const tab = await read("components/settings/ScreenShareTab.tsx");
assert.match(tab, /checked=\{quietWhileSharing\}/);
assert.match(tab, /saveQuietWhileSharing\(e\.target\.checked\)/);
const self = await read("lib/presence/self.ts");
assert.match(self, /\|\| silencedBySharing\(sharing, quietWhileSharingSnapshot\(\)\)/);
const engine = await read("lib/sounds/engine.ts");
assert.match(engine, /isDoNotDisturb\(\)\) return; \/\/ Não perturbar: nem o som de aviso/, "o som de aviso passa por isDoNotDisturb");

console.log("routes90 ok");
