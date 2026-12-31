// "Marcar tudo como lido" (Shift+Esc e comando da paleta): client/src/lib/chat/markAllRead.ts, ChatStore.markAllRead, commands.ts.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const load = async (parts, tail = "") => {
  const joined = (await Promise.all(parts.map(read))).map((s) => s.replace(/^import .*$/gm, "")).join("\n") + tail;
  const js = ts.transpileModule(joined, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
};

// --- a tecla e o aviso ---
const k = await load(["lib/chat/markAllRead.ts"]);
const key = (o) => ({ key: "Escape", shiftKey: true, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...o });
assert.equal(k.isMarkAllReadKey(key({})), true);
assert.equal(k.isMarkAllReadKey(key({ shiftKey: false })), false, "Esc sozinho fecha janelas");
assert.equal(k.isMarkAllReadKey(key({ key: "Enter" })), false);
assert.equal(k.isMarkAllReadKey(key({ ctrlKey: true })), false);
assert.equal(k.isMarkAllReadKey(key({ metaKey: true })), false);
assert.equal(k.isMarkAllReadKey(key({ altKey: true })), false);
assert.equal(k.isMarkAllReadKey(key({ repeat: true })), false, "segurar a tecla não repete");
assert.equal(k.isMarkAllReadKey({ key: "Escape", shiftKey: true, ctrlKey: false, metaKey: false, altKey: false }), true, "repeat ausente");
assert.match(k.markAllReadNotice(0), /em dia/);
assert.match(k.markAllReadNotice(-3), /em dia/);
assert.equal(k.markAllReadNotice(1), "1 mensagem marcada como lida.");
assert.equal(k.markAllReadNotice(7), "7 mensagens marcadas como lidas.");

// --- o ChatStore de verdade ---
const mod = await load(["lib/notify/levels.ts", "lib/chat/direct.ts", "lib/chat/threads.ts", "lib/chat/store.ts"], "\nexport { ChatStore };");
const store = new mod.ChatStore();
let emits = 0;
store.subscribe?.(() => emits++);
assert.equal(store.markAllRead(), 0, "nada para limpar");
store.setSelf?.("eu");
const msg = (id, channelId, extra = {}) => ({ id, channelId, groupId: "g1", authorId: "outro", authorName: "Outro", body: "oi", createdAt: id, mentions: [], ...extra });
store.setLevelResolver?.(() => "all");
store.setActive?.("c-aberto");
store.receive?.(msg(1, "c1"));
store.receive?.(msg(2, "c1"));
store.receive?.(msg(3, "c2"));
assert.equal(store.getUnread("c1"), 2);
assert.equal(store.getUnread("c2"), 1);
const before = emits;
assert.equal(store.markAllRead(), 3, "devolve quantas saíram da conta");
assert.equal(store.getUnread("c1"), 0);
assert.equal(store.getUnread("c2"), 0);
assert.ok(emits > before, "avisa quem escuta");
assert.equal(store.markAllRead(), 0, "segunda vez não faz nada");
store.receive?.(msg(4, "c1"));
assert.equal(store.getUnread("c1"), 1, "volta a contar depois");

// --- ligação ---
const cmd = await read("lib/commands.ts");
assert.match(cmd, /id: "action:mark-all-read"/);
assert.match(cmd, /if \(ctx\.markAllRead\) \{/);
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /useMarkAllReadShortcut\(markAllRead\)/);
assert.match(frame, /markAllRead,\n(\s+exportChat,\n)?([\s\S]*?isAccount: friends\.enabled,\n)?\s+logout: onLogout,/, "a paleta recebe o comando");
assert.match(frame, /chatStore\.markAllRead\(\)/);
assert.match(frame, /<Toast toast=\{readToast\} \/>/);
const hook = await read("hooks/useMarkAllReadShortcut.ts");
assert.match(hook, /aria-modal="true"/, "com janela aberta por cima não age");
assert.match(hook, /e\.preventDefault\(\)/);
const help = await read("components/help/ShortcutsHelp.tsx");
assert.match(help, /keys: \["Shift", "Esc"\]/);

console.log("routes79 ok");
