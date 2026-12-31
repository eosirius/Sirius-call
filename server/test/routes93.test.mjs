// Mensagens compridas recolhidas com "Mostrar mais" (client/src/lib/chat/collapse.ts + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const js = ts.transpileModule(await read("lib/chat/collapse.ts"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

assert.equal(m.COLLAPSE_LINES, 12);
assert.equal(m.COLLAPSE_CHARS, 700);

// lineCount
assert.equal(m.lineCount(""), 0);
assert.equal(m.lineCount("oi"), 1);
assert.equal(m.lineCount("a\nb"), 2);
assert.equal(m.lineCount("a\r\nb\r\nc"), 3, "CRLF conta uma quebra por linha");
assert.equal(m.lineCount("a\rb"), 2);
assert.equal(m.lineCount("a\n\n\nb"), 4, "linhas vazias contam");
assert.equal(m.lineCount("a\n"), 2);

// isLongMessage: limites exatos
assert.equal(m.isLongMessage(""), false);
assert.equal(m.isLongMessage("oi, tudo bem?"), false);
assert.equal(m.isLongMessage("x".repeat(700)), false, "700 letras ainda cabem");
assert.equal(m.isLongMessage("x".repeat(701)), true, "701 recolhe");
assert.equal(m.isLongMessage(Array(12).fill("a").join("\n")), false, "12 linhas ainda cabem");
assert.equal(m.isLongMessage(Array(13).fill("a").join("\n")), true, "13 linhas recolhe");
assert.equal(m.isLongMessage(Array(13).fill("a").join("\r\n")), true, "13 linhas com CRLF");
assert.equal(m.isLongMessage(Array(12).fill("a").join("\r\n")), false);
assert.equal(m.isLongMessage("x".repeat(2000)), true, "o máximo do chat");
assert.equal(m.isLongMessage("\n".repeat(20)), true, "só quebras também");

// rótulo
assert.equal(m.collapseLabel(false), "Mostrar mais");
assert.equal(m.collapseLabel(true), "Mostrar menos");

// ligação
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /const long = isLongMessage\(message\.body\);/);
assert.match(panel, /const \[expanded, setExpanded\] = useState\(false\);/, "cada mensagem começa recolhida");
assert.match(panel, /data-collapsed=\{long && !expanded \? "true" : undefined\}/);
assert.match(panel, /long && !expanded \? "max-h-56 overflow-hidden" : undefined/);
assert.match(panel, /\{long && \(\s+<button[\s\S]*?aria-expanded=\{expanded\}[\s\S]*?setExpanded\(\(open\) => !open\)[\s\S]*?collapseLabel\(expanded\)/, "botão alterna");
// o texto recolhido continua inteiro no DOM (selecionar, copiar e buscar não perdem nada): só o CSS esconde
assert.match(panel, /<MessageText text=\{message\.body\}/);

console.log("routes93 ok");
