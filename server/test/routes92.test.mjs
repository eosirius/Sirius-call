// Título da aba em chamada (client/src/lib/page/title.ts `titleFor` + hooks/useTitleBadge.ts).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const js = ts.transpileModule(await read("lib/page/title.ts"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const { titleFor, CALL_TITLE, BASE_TITLE } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

assert.equal(BASE_TITLE, "Sirius-call");
assert.equal(CALL_TITLE, "🔊 Em chamada · Sirius-call");
assert.equal(titleFor(0, false), "Sirius-call");
assert.equal(titleFor(0, true), "🔊 Em chamada · Sirius-call");
assert.equal(titleFor(3, false), "(3) Sirius-call");
assert.equal(titleFor(3, true), "(3) 🔊 Em chamada · Sirius-call");
assert.equal(titleFor(250, true), "(99+) 🔊 Em chamada · Sirius-call");
assert.equal(titleFor(-1, true), "🔊 Em chamada · Sirius-call", "negativo = sem aviso, mas continua em chamada");
assert.equal(titleFor(Number.NaN, false), "Sirius-call");

const hook = await read("hooks/useTitleBadge.ts");
assert.match(hook, /export function useTitleBadge\(inCall: boolean\)/);
assert.match(hook, /document\.title = titleFor\(unread, inCall\);/);
assert.match(hook, /\}, \[unread, inCall\]\);/, "troca de título ao entrar/sair da chamada");
assert.match(hook, /document\.title = BASE_TITLE/, "ao sair do app volta ao título de sempre");
const app = await read("App.tsx");
assert.match(app, /useTitleBadge\(session !== null\)/);

console.log("routes92 ok");
