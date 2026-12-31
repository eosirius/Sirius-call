// Atalho "↑ no campo vazio edita a sua última mensagem" (client/src/lib/chat/editShortcut.ts + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/editShortcut.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const msg = (id, authorId, extra = {}) => ({ id, authorId, sticker: null, ...extra });
// canEditMessage
assert.equal(m.canEditMessage(msg(1, "eu"), "eu"), true);
assert.equal(m.canEditMessage(msg(1, "outro"), "eu"), false, "só as minhas");
assert.equal(m.canEditMessage(msg(1, "eu", { sticker: "s:oi" }), "eu"), false, "figurinha não");
assert.equal(m.canEditMessage(msg(1, "eu", { poll: {} }), "eu"), false, "enquete não");
assert.equal(m.canEditMessage(msg(1, "eu", { event: {} }), "eu"), false, "evento não");
assert.equal(m.canEditMessage(msg(1, "eu", { poll: null, event: null }), "eu"), true, "null = não é enquete nem evento");
assert.equal(m.canEditMessage({ id: 1, authorId: "eu" }, "eu"), true, "campos ausentes");
assert.equal(m.canEditMessage(msg(1, "eu", { attachment: { kind: "image" }, body: "" }), "eu"), true, "foto sem legenda dá para legendar");

// lastEditableId
assert.equal(m.lastEditableId([], "eu"), null);
assert.equal(m.lastEditableId([msg(1, "a"), msg(2, "b")], "eu"), null, "nenhuma minha");
assert.equal(m.lastEditableId([msg(1, "eu"), msg(2, "outro"), msg(3, "eu"), msg(4, "outro")], "eu"), 3, "a mais recente minha");
assert.equal(m.lastEditableId([msg(1, "eu"), msg(2, "eu", { sticker: "s:oi" }), msg(3, "eu", { poll: {} })], "eu"), 1, "pula figurinha e enquete");
assert.equal(m.lastEditableId([msg(1, "eu"), msg(2, "eu")], "eu"), 2);
assert.equal(m.lastEditableId([msg(7, "eu")], "eu"), 7);

// opensLastEdit
const key = (extra = {}) => ({ key: "ArrowUp", shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, ...extra });
assert.equal(m.opensLastEdit(key(), "", false), true);
assert.equal(m.opensLastEdit(key(), "a", false), false, "campo com texto: ↑ só move o cursor");
assert.equal(m.opensLastEdit(key(), " ", false), false, "só um espaço também é texto");
assert.equal(m.opensLastEdit(key(), "\n", false), false);
assert.equal(m.opensLastEdit(key(), "", true), false, "lista de menções ou comandos aberta");
assert.equal(m.opensLastEdit(key({ key: "ArrowDown" }), "", false), false);
assert.equal(m.opensLastEdit(key({ key: "Enter" }), "", false), false);
for (const mod of ["shiftKey", "ctrlKey", "altKey", "metaKey"]) assert.equal(m.opensLastEdit(key({ [mod]: true }), "", false), false, mod);
assert.equal(m.opensLastEdit(key({ isComposing: true }), "", false), false, "durante a composição");

// Ligação no painel de chat
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /opensLastEdit\(e\.nativeEvent, draft, mentionList\.length > 0 \|\| commandList\.length > 0 \|\| emojiList\.length > 0\)/);
assert.match(panel, /const id = lastEditableId\(messages, selfId\);\s*if \(id !== null\) \{\s*e\.preventDefault\(\);\s*setEditRequestId\(id\);/, "sem mensagem editável, ↑ segue normal");
assert.match(panel, /const canEdit = mine && canEditMessage\(message, selfId\);/, "o botão de lápis e o atalho usam a mesma regra");
assert.match(panel, /editRequested=\{editRequestId === message\.id\}/);
assert.match(panel, /onEditRequestHandled=\{\(\) => setEditRequestId\(null\)\}/, "o pedido é zerado");
assert.match(panel, /onEditClosed=\{\(\) => input\.current\?\.focus\(\)\}/, "o foco volta ao campo");
assert.match(panel, /if \(wasEditing\.current && !editing\) onEditClosed\(\)/);
assert.match(panel, /if \(canEdit && !editing\) startEdit\(\);\s*onEditRequestHandled\(\);/);
const help = await read("components/help/ShortcutsHelp.tsx");
assert.match(help, /keys: \["↑"\], what: "Com o campo vazio, editar a sua última mensagem"/);
console.log("routes72 ok");
