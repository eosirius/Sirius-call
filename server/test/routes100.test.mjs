// Ctrl+K: trocar o status pela paleta (client/src/lib/commands.ts: STATUS_SHORTCUTS, statusNotice + AppFrame).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const compile = (code) => ts.transpileModule(code, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const js = compile(await read("components/settings/settingsTabs.ts")) + "\n" + compile((await read("lib/commands.ts")).replace(/^import .*$/gm, ""));
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const base = (extra = {}) => ({ groups: [], viewed: null, joinChannel() {}, viewGroup() {}, openSettings() {}, openAddGroup() {}, openQuickRoom() {}, toggleMembers() {}, ...extra });
const ids = (cmds) => cmds.map((c) => c.id);

// convidado (sem setStatus): nenhum comando de status
assert.ok(!ids(m.buildCommands(base())).some((id) => id.startsWith("status:")));

// conta: quatro comandos, cada um chama setStatus com o modo e o tempo certos
const calls = [];
const cmds = m.buildCommands(base({ setStatus: (p, min) => calls.push([p, min]) }));
const status = cmds.filter((c) => c.id.startsWith("status:"));
assert.deepEqual(status.map((c) => c.id), ["status:dnd-1h", "status:dnd", "status:online", "status:invisible"]);
for (const c of status) {
  assert.equal(c.kind, "action");
  assert.ok(c.subtitle.startsWith("Status · "));
  c.run();
}
assert.deepEqual(calls, [["dnd", 60], ["dnd", undefined], ["online", undefined], ["invisible", undefined]]);
assert.equal(new Set(ids(cmds)).size, cmds.length, "ids únicos");

// só Não perturbar tem tempo
for (const s of m.STATUS_SHORTCUTS) if (s.minutes !== undefined) assert.equal(s.presence, "dnd");
assert.equal(m.STATUS_SHORTCUTS.length, 4);

// busca
const find = (q) => ids(m.filterCommands(cmds, q));
assert.ok(find("nao perturbar").includes("status:dnd-1h"));
assert.equal(find("nao perturbar")[0], "status:dnd-1h", "o de 1 hora vem primeiro");
assert.ok(find("foco").includes("status:dnd"));
assert.ok(find("invisivel").includes("status:invisible"));
assert.ok(find("disponivel").includes("status:online"));

// avisos
assert.equal(m.statusNotice("dnd", 60), "Não perturbar por 1 hora.");
assert.equal(m.statusNotice("dnd", 30), "Não perturbar por 30 min.");
assert.equal(m.statusNotice("dnd"), "Não perturbar ligado.");
assert.equal(m.statusNotice("dnd", 0), "Não perturbar ligado.", "0 minutos = sem tempo");
assert.equal(m.statusNotice("online"), "Você está disponível.");
assert.equal(m.statusNotice("invisible"), "Você está invisível.");

// ligação
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /setStatus: friends\.enabled\s+\? \(presence, minutes\) => \{/, "só com conta");
assert.match(frame, /\.setPresence\(presence, minutes\)\s+\.then\(\(\) => showReadToast\(statusNotice\(presence, minutes\), "info"\)\)\s+\.catch\(\(\) => showReadToast\("Não foi possível trocar o status\.", "error"\)\)/);
assert.match(frame, /exportChat, showReadToast\]/, "dependências do memo");

console.log("routes100 ok");
