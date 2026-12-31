// Não lidas no título da aba (client/src/lib/page/title.ts + hooks/useTitleBadge.ts ligado no App).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const src = (await readFile(new URL("lib/page/title.ts", CLIENT), "utf8")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const { BASE_TITLE, unreadLabel, titleWithUnread } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

assert.equal(BASE_TITLE, "Sirius-call");
assert.equal(titleWithUnread(0), "Sirius-call");
assert.equal(titleWithUnread(1), "(1) Sirius-call");
assert.equal(titleWithUnread(99), "(99) Sirius-call");
assert.equal(titleWithUnread(100), "(99+) Sirius-call");
assert.equal(titleWithUnread(5000), "(99+) Sirius-call");
assert.equal(titleWithUnread(-3), "Sirius-call", "negativo = sem aviso");
assert.equal(titleWithUnread(Number.NaN), "Sirius-call");
assert.equal(titleWithUnread(Number.POSITIVE_INFINITY), "Sirius-call", "infinito não vira aviso");
assert.equal(titleWithUnread(2.9), "(2) Sirius-call", "arredonda para baixo");
assert.equal(titleWithUnread(0.5), "Sirius-call", "menos de 1 = nada");
assert.equal(titleWithUnread(3, "Outro"), "(3) Outro");
assert.equal(unreadLabel(7), "7");

// Ligação: o hook usa o total do chat e devolve o título ao desmontar; o App o chama dentro do app logado.
const hook = await readFile(new URL("hooks/useTitleBadge.ts", CLIENT), "utf8");
assert.match(hook, /useTotalUnread\(\)/); assert.match(hook, /document\.title = titleFor\(unread, inCall\)/);
assert.match(hook, /document\.title = BASE_TITLE/, "ao sair volta o título");
const app = await readFile(new URL("App.tsx", CLIENT), "utf8");
assert.match(app, /function SignedInShell[\s\S]*?useTitleBadge\(session !== null\);/, "chamado dentro do app logado");
const html = await readFile(new URL("../../client/index.html", import.meta.url), "utf8");
assert.ok(html.includes("<title>" + BASE_TITLE + "</title>"), "o título base é o do index.html");
console.log("routes67 ok");
