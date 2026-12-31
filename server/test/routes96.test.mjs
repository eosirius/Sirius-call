// Ctrl+B / Ctrl+I / Ctrl+Shift+X no campo de mensagem (client/src/lib/chat/wrapSelection.ts + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const js = ts.transpileModule(await read("lib/chat/wrapSelection.ts"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const richJs = ts.transpileModule((await read("lib/chat/richText.ts")).replace(/^import .*$/gm, "const linkify = (t) => [{ kind: \"text\", text: t }];"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;

// markerForKey
const key = (over) => ({ key: "b", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, ...over });
assert.equal(m.markerForKey(key({})), "**");
assert.equal(m.markerForKey(key({ key: "B" })), "**", "maiúscula (Caps Lock)");
assert.equal(m.markerForKey(key({ ctrlKey: false, metaKey: true })), "**", "Cmd no Mac");
assert.equal(m.markerForKey(key({ ctrlKey: false })), null, "sem Ctrl/Cmd");
assert.equal(m.markerForKey(key({ altKey: true })), null, "AltGr não");
assert.equal(m.markerForKey(key({ shiftKey: true })), null, "Ctrl+Shift+B é outra coisa");
assert.equal(m.markerForKey(key({ isComposing: true })), null, "durante a composição de acentos");
assert.equal(m.markerForKey(key({ key: "i" })), "*");
assert.equal(m.markerForKey(key({ key: "i", shiftKey: true })), null);
assert.equal(m.markerForKey(key({ key: "x", shiftKey: true })), "~~");
assert.equal(m.markerForKey(key({ key: "x" })), null, "Ctrl+X puro é recortar");
assert.equal(m.markerForKey(key({ key: "k" })), null);
assert.equal(m.markerForKey(key({ key: "Enter" })), null);

// toggleMarker: pôr
const on = (text, s, e, mk) => m.toggleMarker(text, s, e, mk);
const sel = (r) => r.text.slice(r.start, r.end);
let r = on("oi mundo", 3, 8, "**");
assert.deepEqual([r.text, sel(r)], ["oi **mundo**", "mundo"], "a seleção continua nas letras");
r = on("oi mundo", 3, 8, "*");
assert.equal(r.text, "oi *mundo*");
r = on("oi mundo", 3, 8, "~~");
assert.equal(r.text, "oi ~~mundo~~");
r = on("oi  mundo ", 2, 10, "*");
assert.deepEqual([r.text, sel(r)], ["oi  *mundo* ", "mundo"], "espaços das pontas ficam fora");
r = on("oi mundo", 8, 8, "**");
assert.deepEqual([r.text, r.start, r.end], ["oi mundo****", 10, 10], "sem seleção: par vazio, cursor no meio");
r = on("", 0, 0, "*");
assert.deepEqual([r.text, r.start, r.end], ["**", 1, 1]);
r = on("a   b", 1, 4, "**");
assert.equal(r.text, "a****b", "só espaços selecionados: par vazio no lugar (os espaços saem)");
assert.deepEqual([r.start, r.end], [3, 3]);
r = on("abc", 3, 1, "**");
assert.equal(r.text, "a**bc**", "início e fim trocados valem");
r = on("abc", -5, 99, "**");
assert.equal(r.text, "**abc**", "fora dos limites: trava no texto");

// tirar: marcadores dentro da seleção
r = on("oi **mundo**", 3, 12, "**");
assert.deepEqual([r.text, sel(r)], ["oi mundo", "mundo"]);
r = on("oi *mundo*", 3, 10, "*");
assert.equal(r.text, "oi mundo");
r = on("oi ~~mundo~~", 3, 12, "~~");
assert.equal(r.text, "oi mundo");
// tirar: marcadores logo em volta
r = on("oi **mundo**", 5, 10, "**");
assert.deepEqual([r.text, sel(r)], ["oi mundo", "mundo"]);
r = on("oi *mundo*", 4, 9, "*");
assert.equal(r.text, "oi mundo");
r = on("oi ~~mundo~~", 5, 10, "~~");
assert.equal(r.text, "oi mundo");
// itálico e negrito se entendem
r = on("**x**", 2, 3, "*");
assert.equal(r.text, "***x***", "negrito + itálico, não desfaz o negrito");
r = on("***x***", 3, 4, "*");
assert.equal(r.text, "**x**", "tira só o itálico");
r = on("***x***", 3, 4, "**");
assert.equal(r.text, "*x*", "tira só o negrito");
r = on("*x*", 1, 2, "**");
assert.equal(r.text, "***x***", "negrito sobre itálico");
r = on("**x**", 0, 5, "*");
assert.equal(r.text, "***x***", "selecionando tudo, o itálico ainda põe");
r = on("***x***", 0, 7, "*");
assert.equal(r.text, "**x**");
// marcador só de um lado não conta como par
r = on("oi **mundo", 5, 10, "**");
assert.equal(r.text, "oi ****mundo**");
// só marcadores selecionados
r = on("****", 0, 4, "**");
assert.equal(r.text, "********", "sem letras: só põe, não desfaz");
// ida e volta
for (const mk of ["**", "*", "~~"]) {
  const wrapped = on("texto qualquer", 0, 5, mk);
  const back = on(wrapped.text, wrapped.start, wrapped.end, mk);
  assert.equal(back.text, "texto qualquer", `ida e volta com ${mk}`);
  assert.deepEqual([back.start, back.end], [0, 5]);
}

// o que o atalho produz é realmente formatação para o renderizador do chat
const rich = await import("data:text/javascript;base64," + Buffer.from(richJs).toString("base64"));
const styled = (t) => rich.emphasize(t).find((p) => p.styles)?.styles ?? [];
assert.deepEqual(styled(on("oi mundo", 3, 8, "**").text), ["bold"]);
assert.deepEqual(styled(on("oi mundo", 3, 8, "*").text), ["italic"]);
assert.deepEqual(styled(on("oi mundo", 3, 8, "~~").text), ["strike"]);
assert.deepEqual(styled(on("**x**", 2, 3, "*").text).slice().sort(), ["bold", "italic"], "negrito + itálico vira os dois estilos");
assert.deepEqual(styled(on("oi mundo", 3, 8, "**").text).length, 1);

// ligação
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /const marker = markerForKey\(e\.nativeEvent\);\s+if \(marker\) \{\s+e\.preventDefault\(\);\s+formatSelection\(e\.currentTarget, marker\);\s+return;/);
assert.match(panel, /if \(edit\.text\.length > MAX_CHARS\) return;/, "nunca passa do limite de 2000");
assert.match(panel, /input\.current\?\.setSelectionRange\(edit\.start, edit\.end\)/);
const help = await read("components/help/ShortcutsHelp.tsx");
assert.match(help, /keys: \[MOD, "B"\]/);
assert.match(help, /keys: \[MOD, "I"\]/);
assert.match(help, /keys: \[MOD, "Shift", "X"\]/);

console.log("routes96 ok");
