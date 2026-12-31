// "Entrar com o microfone desligado" (client/src/lib/call/joinPrefs.ts + RoomPage + AudioVideoTab).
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
const js = ts.transpileModule(prelude + (await read("lib/call/joinPrefs.ts")).replace(/^import .*$/gm, ""), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const load = (tag = "") => import("data:text/javascript;base64," + Buffer.from(js + "\n//" + tag).toString("base64"));
const m = await load("a");

// parseJoinMuted
assert.equal(m.parseJoinMuted("1"), true);
for (const v of [null, undefined, "", "0", "true", 1, true, "11", " 1"]) assert.equal(m.parseJoinMuted(v), false, JSON.stringify(v));
// opensMicOnJoin
assert.equal(m.opensMicOnJoin(undefined, false), true, "padrão: entra falando");
assert.equal(m.opensMicOnJoin(undefined, true), false, "pediu para entrar mudo");
assert.equal(m.opensMicOnJoin("audience", false), false, "palco: não abre sozinho");
assert.equal(m.opensMicOnJoin("speaker", false), false);
assert.equal(m.opensMicOnJoin("speaker", true), false);
assert.equal(m.opensMicOnJoin("", false), false, "papel de palco vazio ainda é palco");

// estado + armazenamento
assert.equal(m.joinMutedSnapshot(), false); assert.equal(m.useJoinMuted(), false);
m.saveJoinMuted(true);
assert.equal(m.joinMutedSnapshot(), true); assert.equal(store.get("discord-lite:join-muted"), "1", "chave com o prefixo de sempre");
assert.equal((await load("b")).joinMutedSnapshot(), true, "lembra na próxima abertura");
m.saveJoinMuted(false);
assert.equal(m.joinMutedSnapshot(), false); assert.equal(store.has("discord-lite:join-muted"), false, "desligado apaga a chave");
assert.equal((await load("c")).joinMutedSnapshot(), false);
// sem armazenamento: vale na sessão
globalThis.localStorage = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } };
const m2 = await load("d"); assert.equal(m2.joinMutedSnapshot(), false); m2.saveJoinMuted(true); assert.equal(m2.joinMutedSnapshot(), true);

// ligação
const room = await read("pages/RoomPage.tsx");
assert.match(room, /const \[micOnJoin\] = useState\(\(\) => opensMicOnJoin\(session\.stageRole, joinMutedSnapshot\(\)\)\);/, "lido uma vez por conexão");
assert.match(room, /audio=\{micOnJoin\}/);
assert.ok(!/audio=\{session\.stageRole/.test(room));
const tab = await read("components/settings/AudioVideoTab.tsx");
assert.match(tab, /<JoinMutedSection \/>/);
const section = await read("components/settings/JoinMutedSection.tsx");
assert.match(section, /checked=\{joinMuted\}/); assert.match(section, /saveJoinMuted\(e\.target\.checked\)/);
console.log("routes73 ok");
