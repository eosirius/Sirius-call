// Rascunhos do chat: client/src/lib/chat/drafts.ts e a ligação no ChatPanel.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
function fakeStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: (k) => void m.delete(k), _m: m }; }
globalThis.window = { localStorage: fakeStorage() };
async function load(rel) {
  const src = (await readFile(new URL(rel, CLIENT), "utf8")).replace(/^import .*$/gm, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}
const { loadDraft, saveDraft, MAX_DRAFTS, MAX_DRAFT_CHARS } = await load("lib/chat/drafts.ts");
const stored = (u) => window.localStorage.getItem("discord-lite:drafts:" + u);

assert.equal(loadDraft("u1", "c1"), "", "sem rascunho");
saveDraft("u1", "c1", "oi gente");
assert.equal(loadDraft("u1", "c1"), "oi gente");
assert.equal(loadDraft("u1", "c2"), "", "por conversa");
assert.equal(loadDraft("u2", "c1"), "", "por conta");
saveDraft("u1", "c1", "oi gente, tudo bem?\ncom quebra");
assert.equal(loadDraft("u1", "c1"), "oi gente, tudo bem?\ncom quebra", "troca o texto e guarda quebras de linha");
saveDraft("u1", "c1", "   \n ");
assert.equal(loadDraft("u1", "c1"), "", "só espaço apaga");
assert.equal(stored("u1"), null, "sem rascunhos não sobra nada guardado");
saveDraft("u1", "nada", ""); // apagar o que não existe não quebra
assert.equal(stored("u1"), null);
// espaços do começo e do fim do que a pessoa escreveu ficam (ela pode estar no meio de uma frase)
saveDraft("u1", "c1", "  oi ");
assert.equal(loadDraft("u1", "c1"), "  oi ");
// tamanho
saveDraft("u1", "c1", "x".repeat(MAX_DRAFT_CHARS + 500));
assert.equal(loadDraft("u1", "c1").length, MAX_DRAFT_CHARS);
// lixo guardado
for (const junk of ["{", "[]", "null", "7", '{"a":5,"b":"","c":"  ","d":"ok"}']) {
  window.localStorage.setItem("discord-lite:drafts:uj", junk);
  assert.equal(loadDraft("uj", "a"), "", junk);
  assert.equal(loadDraft("uj", "b"), "", junk);
  assert.equal(loadDraft("uj", "c"), "", junk);
  assert.equal(loadDraft("uj", "d"), junk.includes('"d":"ok"') ? "ok" : "", junk);
}
// armazenamento quebrado não lança
const real = window.localStorage;
window.localStorage = { getItem() { throw new Error("negado"); }, setItem() { throw new Error("cheio"); }, removeItem() { throw new Error("x"); } };
assert.equal(loadDraft("u1", "c1"), "");
saveDraft("u1", "c1", "oi");
window.localStorage = real;
// teto de conversas
for (let i = 0; i < MAX_DRAFTS + 10; i++) saveDraft("ul", `c${i}`, `texto ${i}`);
assert.equal(loadDraft("ul", "c0"), "", "o mais antigo saiu");
assert.equal(loadDraft("ul", `c${MAX_DRAFTS + 9}`), `texto ${MAX_DRAFTS + 9}`);
assert.equal(Object.keys(JSON.parse(stored("ul"))).length, MAX_DRAFTS);
saveDraft("ul", "c15", "reescrito"); // mexer num rascunho o torna o mais novo
for (let i = 0; i < 20; i++) saveDraft("ul", `novo${i}`, "x");
assert.equal(loadDraft("ul", "c15"), "reescrito", "rascunho mexido de novo não é o primeiro a sair");

// ligação na tela
const panel = await readFile(new URL("components/chat/ChatPanel.tsx", CLIENT), "utf8");
assert.ok(panel.includes("useDraft(selfId, key)"), "o campo usa o rascunho da conversa (canal ou tópico)");
const hook = await readFile(new URL("hooks/useDraft.ts", CLIENT), "utf8");
assert.ok(hook.includes('addEventListener("pagehide", flush)'), "grava ao fechar a aba");
assert.ok(hook.includes("useEffect(() => flush, [conversation, flush])"), "grava ao trocar de conversa");
console.log("routes56 ok");
