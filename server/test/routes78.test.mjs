// Menu do botão direito numa mensagem (client/src/lib/chat/messageMenu.ts + MessageContextMenu + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await Promise.all(["lib/chat/remindMessage.ts", "lib/chat/messageMenu.ts"].map(read))).map((t) => t.replace(/^import .*$/gm, "")).join("\n");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const none = { hasText: false, canCopyLink: false, canPin: false, pinned: false, canSave: false, saved: false, canRemind: false, canThread: false, hasThread: false, canEdit: false, canDelete: false };
const names = (ctx) => m.messageMenuItems({ ...none, ...ctx }).map((i) => i.action);
const labels = (ctx) => m.messageMenuItems({ ...none, ...ctx }).map((i) => i.label);

// Sempre dá para responder; sem mais nada, é só isso.
assert.deepEqual(names({}), ["reply"]);
// Tudo ligado, na ordem de uso, e Apagar por último e perigoso.
const all = { hasText: true, canCopyLink: true, canPin: true, canSave: true, canRemind: true, canThread: true, canEdit: true, canDelete: true };
assert.deepEqual(names(all), ["reply", "copy-text", "copy-link", "pin", "save", "remind", "thread", "edit", "delete"]);
const items = m.messageMenuItems({ ...none, ...all });
assert.equal(items.at(-1).danger, true);
assert.equal(items.filter((i) => i.danger).length, 1, "só Apagar é perigoso");
// Cada item só aparece com a sua permissão.
assert.deepEqual(names({ hasText: true }), ["reply", "copy-text"]);
assert.deepEqual(names({ canCopyLink: true }), ["reply", "copy-link"]);
assert.deepEqual(names({ canPin: true }), ["reply", "pin"]);
assert.deepEqual(names({ canSave: true }), ["reply", "save"]);
assert.deepEqual(names({ canThread: true }), ["reply", "thread"]);
assert.deepEqual(names({ canRemind: true }), ["reply", "remind"]);
assert.deepEqual(labels({ canRemind: true }), ["Responder", "Lembrar-me disto…"]);
// "Lembrar-me disto…" abre as 3 escolhas, sem perigo
const remind = m.messageMenuItems({ ...none, canRemind: true }).find((i) => i.action === "remind");
assert.deepEqual(remind.children.map((c) => c.action), ["remind-1h", "remind-3h", "remind-tomorrow"]);
assert.deepEqual(remind.children.map((c) => c.label), ["Daqui a 1 hora", "Daqui a 3 horas", "Amanhã às 9h"]);
assert.equal(remind.children.some((c) => c.danger), false);
assert.equal(m.messageMenuItems({ ...none }).some((i) => i.children), false, "só o lembrete tem submenu");
assert.deepEqual(names({ canEdit: true }), ["reply", "edit"]);
assert.deepEqual(names({ canDelete: true }), ["reply", "delete"]);
// Rótulos mudam com o estado.
assert.deepEqual(labels({ canPin: true, pinned: false }), ["Responder", "Fixar"]);
assert.deepEqual(labels({ canPin: true, pinned: true }), ["Responder", "Desafixar"]);
assert.deepEqual(labels({ canSave: true, saved: false }), ["Responder", "Salvar mensagem"]);
assert.deepEqual(labels({ canSave: true, saved: true }), ["Responder", "Tirar das salvas"]);
assert.deepEqual(labels({ canThread: true, hasThread: false }), ["Responder", "Criar tópico"]);
assert.deepEqual(labels({ canThread: true, hasThread: true }), ["Responder", "Abrir tópico"]);

// keepNativeMenu: texto selecionado, link, mídia e campos ficam com o menu do navegador.
const el = (matches) => ({ closest: (sel) => (matches.some((t) => sel.split(",").map((x) => x.trim()).includes(t)) ? {} : null) });
assert.equal(m.keepNativeMenu(el([]), ""), false, "clique comum abre o nosso");
assert.equal(m.keepNativeMenu(el([]), "trecho"), true, "texto selecionado: copiar do navegador");
assert.equal(m.keepNativeMenu(el([]), "   "), false, "seleção só de espaços não conta");
for (const tag of ["a", "img", "video", "audio", "textarea", "input", "select"]) assert.equal(m.keepNativeMenu(el([tag]), ""), true, tag);
assert.equal(m.keepNativeMenu(null, ""), false);
assert.equal(m.keepNativeMenu({}, ""), false, "alvo sem closest (nó de texto)");

// Ligação: a linha da mensagem abre o menu e o componente existe e usa os ganchos de animação.
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /onContextMenu=\{openMenu\}/);
assert.match(panel, /messageMenuItems\(\{/);
assert.match(panel, /keepNativeMenu\(/);
assert.match(panel, /lazy\(\(\) => import\("\.\/MessageContextMenu"\)\)/);
assert.match(panel, /e\.currentTarget\.contains\(e\.target as Node\)/, "clique direito dentro do portal não reabre");
assert.match(panel, /editing \|\| e\.shiftKey/, "Shift + botão direito deixa o menu do navegador");
assert.match(panel, /onPin\(!message\.pinnedAt\)/, "fixar inverte o estado atual");
assert.match(panel, /canEdit: canEdit && !editing,\n\s+canDelete,\n/, "Apagar só com a permissão de apagar");
for (const act of ["reply", "copy-text", "copy-link", "pin", "save", "thread", "edit"]) assert.match(panel, new RegExp(`action === "${act}"`), act);
const menu = await read("components/chat/MessageContextMenu.tsx");
assert.match(menu, /useClosing/);
assert.match(menu, /role="menu"/);
assert.match(menu, /setOpenGroup\(item\)/, "item com escolhas abre o submenu");
assert.match(menu, /← Voltar/);
assert.match(menu, /if \(item\.danger && armed !== item\.action\) \{\n\s+setArmed\(item\.action\);\n\s+return;/, "Apagar pede segundo clique");
assert.match(menu, /Escape/);
assert.doesNotMatch(menu, /#[0-9a-fA-F]{3,6}\b/, "sem cor fixa");

console.log("routes78 ok");
