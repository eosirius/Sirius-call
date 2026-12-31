// Janela "Novidades" (client/src/lib/whatsNew/*, components/WhatsNew*.tsx, App.tsx, AppTab.tsx).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const js = (code) => ts.transpileModule(code.replace(/^import .*$/gm, ""), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const imp = (code, tag = "") => import("data:text/javascript;base64," + Buffer.from(js(code) + "\n//" + tag).toString("base64"));

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => void store.set(k, String(v)) };
const seen = await imp(await read("lib/whatsNew/seen.ts"));
const entries = await imp(await read("lib/whatsNew/entries.ts"));

// ---- decideWhatsNew
assert.equal(seen.decideWhatsNew("2026-12-31", "2026-12-31", true), "none", "já viu a mais nova");
assert.equal(seen.decideWhatsNew("2026-12-31", "2026-12-31", false), "none");
assert.equal(seen.decideWhatsNew(null, "2026-12-31", false), "mark", "pessoa nova (sem tutorial feito): só marca");
assert.equal(seen.decideWhatsNew(null, "2026-12-31", true), "show", "quem já usava o app e nunca viu novidade");
assert.equal(seen.decideWhatsNew("2026-06-01", "2026-12-31", true), "show", "novidade mais nova que a vista");
assert.equal(seen.decideWhatsNew("2026-06-01", "2026-12-31", false), "show", "já viu antes: mostra mesmo que o tutorial não conste");

// ---- armazenamento por pessoa
assert.equal(seen.readSeen("u1"), null);
seen.markSeen("u1", "2026-12-31");
assert.equal(seen.readSeen("u1"), "2026-12-31"); assert.equal(seen.readSeen("u2"), null, "por pessoa");
assert.equal(store.get("discord-lite:whats-new-seen:u1"), "2026-12-31", "chave com o prefixo de sempre");
globalThis.localStorage = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); } };
assert.equal(seen.readSeen("u1"), null, "sem armazenamento: nunca lança"); seen.markSeen("u1", "x");

// ---- entradas
assert.ok(entries.WHATS_NEW.length >= 1);
assert.equal(entries.LATEST_WHATS_NEW, entries.WHATS_NEW[0], "a mais nova é a primeira");
const ids = entries.WHATS_NEW.map((e) => e.id); assert.equal(new Set(ids).size, ids.length, "ids únicos");
for (const e of entries.WHATS_NEW) {
  assert.match(e.id, /^\d{4}-\d{2}-\d{2}$/, "id é uma data"); assert.ok(e.title.length > 0); assert.ok(e.groups.length > 0);
  for (const g of e.groups) { assert.ok(g.title.length > 0); assert.ok(g.items.length > 0); for (const item of g.items) assert.ok(item.trim().length > 5 && item.length < 400, item); }
}
const sortedDesc = [...ids].sort().reverse(); assert.deepEqual(ids, sortedDesc, "da mais nova para a mais antiga");

// ---- ligação
const ctrl = await read("components/WhatsNewController.tsx");
assert.match(ctrl, /useRef\(decideWhatsNew\(readSeen\(userId\), LATEST_WHATS_NEW\.id, isFirstRunDone\(userId\)\)\)/, "decide uma vez, ao abrir");
assert.match(ctrl, /if \(decision\.current !== "show" \|\| inCall \|\| firstRun\.visible\) return;/, "espera o tutorial e a chamada");
assert.match(ctrl, /markSeen\(userId, LATEST_WHATS_NEW\.id\);\s*setOpen\(false\)/, "fechar marca como vista");
const app = await read("App.tsx");
assert.match(app, /<WhatsNewController userId=\{user\.id\} inCall=\{session !== null\} \/>/);
const tab = await read("components/settings/AppTab.tsx");
assert.match(tab, /Ver as novidades/); assert.match(tab, /<WhatsNewDialog onClose=\{\(\) => setWhatsNewOpen\(false\)\} \/>/);
const dlg = await read("components/WhatsNewDialog.tsx"); assert.match(dlg, /LATEST_WHATS_NEW/); assert.match(dlg, /Entendi/);
console.log("routes76 ok");
