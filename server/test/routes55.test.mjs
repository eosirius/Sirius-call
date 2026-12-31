// Linha "Novas mensagens": client/src/lib/chat/readMarker.ts e a ligação no ChatPanel.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);

// localStorage de mentira (e um que falha, para o plano B)
function fakeStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), _m: m }; }
globalThis.window = { localStorage: fakeStorage() };

async function load(rel) {
  const src = (await readFile(new URL(rel, CLIENT), "utf8")).replace(/^import .*$/gm, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}
const { getReadMarker, setReadMarker, unreadDividerId, MAX_MARKERS } = await load("lib/chat/readMarker.ts");

const U = "u1";
assert.equal(getReadMarker(U, "c1"), null, "nunca abriu");
assert.equal(setReadMarker(U, "c1", 10), 10);
assert.equal(getReadMarker(U, "c1"), 10);
assert.equal(setReadMarker(U, "c1", 5), 10, "nunca volta atrás");
assert.equal(getReadMarker(U, "c1"), 10);
assert.equal(setReadMarker(U, "c1", 10), 10, "igual não muda");
assert.equal(setReadMarker(U, "c1", 11), 11);
assert.equal(getReadMarker("u2", "c1"), null, "cada conta tem as suas marcas");
assert.equal(getReadMarker(U, "c2"), null, "cada canal tem a sua");

// lixo guardado não derruba nada
for (const junk of ["{", "[]", "null", "5", '{"c1":"x","c2":-4,"c3":1.5,"c4":0,"c5":7}']) {
  window.localStorage.setItem("discord-lite:read-marker:uj", junk);
  const valid = junk.includes('"c5":7') ? 7 : null;
  assert.equal(getReadMarker("uj", "c5"), valid, junk);
  assert.equal(getReadMarker("uj", "c1"), null, junk);
  for (const bad of ["c2", "c3", "c4"]) assert.equal(getReadMarker("uj", bad), null, `${bad} em ${junk}`);
}
// armazenamento que quebra: não lança
const real = window.localStorage;
window.localStorage = { getItem() { throw new Error("negado"); }, setItem() { throw new Error("cheio"); } };
assert.equal(getReadMarker(U, "c1"), null);
assert.equal(setReadMarker(U, "c1", 3), 3);
window.localStorage = real;

// teto de canais lembrados: os mais antigos saem, os usados agora ficam
for (let i = 0; i < MAX_MARKERS + 20; i++) setReadMarker("ul", `ch${i}`, 1 + i);
assert.equal(getReadMarker("ul", "ch0"), null, "o mais antigo saiu");
assert.equal(getReadMarker("ul", `ch${MAX_MARKERS + 19}`), MAX_MARKERS + 20, "o mais novo ficou");
assert.equal(Object.keys(JSON.parse(window.localStorage.getItem("discord-lite:read-marker:ul"))).length, MAX_MARKERS);
setReadMarker("ul", "ch30", 9999); // reaproveitado vira o mais novo
for (let i = 0; i < 40; i++) setReadMarker("ul", `novo${i}`, 1);
assert.equal(getReadMarker("ul", "ch30"), 9999, "canal usado de novo não é descartado primeiro");

// onde fica a linha
const m = (id, author) => ({ id, authorId: author });
const list = [m(1, "a"), m(2, "b"), m(3, "a"), m(4, "me"), m(5, "b"), m(6, "a")];
assert.equal(unreadDividerId(list, null, "me"), null, "primeira visita: sem linha");
assert.equal(unreadDividerId(list, 6, "me"), null, "tudo lido");
assert.equal(unreadDividerId(list, 99, "me"), null);
assert.equal(unreadDividerId(list, 2, "me"), 3, "primeira de outra pessoa depois da marca");
assert.equal(unreadDividerId(list, 3, "me"), 5, "minha mensagem (4) não abre a linha");
assert.equal(unreadDividerId(list, 5, "me"), 6);
assert.equal(unreadDividerId(list, 0, "me"), 1);
assert.equal(unreadDividerId([m(4, "me"), m(7, "me")], 1, "me"), null, "só eu escrevi depois");
assert.equal(unreadDividerId([], 1, "me"), null);

// ligação na tela
const panel = await readFile(new URL("components/chat/ChatPanel.tsx", CLIENT), "utf8");
assert.ok(panel.includes("data-unread-divider"), "a linha é desenhada");
assert.ok(panel.includes("grouped={message.id !== dividerId && continuesGroup"), "a mensagem depois da linha abre um grupo novo");
assert.ok(panel.includes('document.visibilityState !== "visible"'), "aba escondida não conta como lida");
assert.ok(panel.includes("const dividerId = threadId ? null"), "tópicos não têm a linha");
assert.ok(panel.includes("if (stickToBottom.current) setReadMarker(selfId, channelId, lastId)"), "só no fim da conversa");
console.log("routes55 ok");
