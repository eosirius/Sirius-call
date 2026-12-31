// Atalhos da paleta (Ctrl+K) para as abas das Configurações (client/src/lib/commands.ts: SETTINGS_SHORTCUTS).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const tabsSrc = await read("components/settings/settingsTabs.ts");
const cmdSrc = (await read("lib/commands.ts")).replace(/^import .*$/gm, "");
const compile = (code) => ts.transpileModule(code, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const js = compile(tabsSrc) + "\n" + compile(cmdSrc);
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const ids = (list) => list.map((c) => c.id);
const base = (extra = {}) => {
  const opened = [];
  const ctx = { groups: [], viewed: null, joinChannel() {}, viewGroup() {}, openSettings: (t) => opened.push(t), openAddGroup() {}, openQuickRoom() {}, toggleMembers() {}, ...extra };
  return { ctx, opened };
};

// a lista cobre as abas que a paleta ainda não tinha e aponta só para abas que existem
const tabIds = new Set(m.SETTINGS_TABS.map((t) => t.id));
for (const s of m.SETTINGS_SHORTCUTS) assert.ok(tabIds.has(s.tab), `aba ${s.tab} existe`);
assert.deepEqual(m.SETTINGS_SHORTCUTS.map((s) => s.tab).sort(), ["account", "app", "collection", "screen", "sounds"]);
const uniqueTabs = new Set(m.SETTINGS_SHORTCUTS.map((s) => s.tab));
assert.equal(uniqueTabs.size, m.SETTINGS_SHORTCUTS.length, "uma entrada por aba");
// perfil, temas e áudio/vídeo já tinham o seu comando: não duplicar
for (const covered of ["profile", "appearance", "audio-video"]) assert.ok(!uniqueTabs.has(covered));
// notificações têm janela própria (action:notifications), não a aba
assert.ok(!uniqueTabs.has("notifications"));
assert.deepEqual(m.SETTINGS_SHORTCUTS.filter((s) => s.accountOnly).map((s) => s.tab), ["account"], "só a conta é exclusiva de quem tem conta");

// convidado: sem a aba Conta
let { ctx, opened } = base();
let cmds = m.buildCommands(ctx);
assert.ok(!ids(cmds).includes("settings:account"), "convidado não vê Conta");
for (const tab of ["sounds", "collection", "app", "screen"]) assert.ok(ids(cmds).includes(`settings:${tab}`), tab);
// conta: tudo
({ ctx, opened } = base({ isAccount: true }));
cmds = m.buildCommands(ctx);
assert.ok(ids(cmds).includes("settings:account"));
// cada comando abre a aba certa
for (const shortcut of m.SETTINGS_SHORTCUTS) {
  opened.length = 0;
  const cmd = cmds.find((c) => c.id === `settings:${shortcut.tab}`);
  assert.ok(cmd, shortcut.tab);
  assert.equal(cmd.kind, "action");
  cmd.run();
  assert.deepEqual(opened, [shortcut.tab]);
  assert.ok(cmd.subtitle.startsWith("Configurações · "));
}
// ids únicos em toda a paleta
const allIds = ids(cmds);
assert.equal(new Set(allIds).size, allIds.length, "nenhum id repetido");
// encontra pelo que a pessoa digita
const find = (text) => ids(m.filterCommands(cmds, text));
assert.ok(find("senha").includes("settings:account"), "senha");
assert.ok(find("2fa").includes("settings:account"));
assert.ok(find("conquistas").includes("settings:collection"));
assert.ok(find("apk").includes("settings:app"));
assert.ok(find("qualidade").includes("settings:screen"));
assert.ok(find("soundboard").includes("settings:sounds"));

// ligação
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /isAccount: friends\.enabled,/);

console.log("routes94 ok");
