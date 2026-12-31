// "Lembrar-me disto" no menu da mensagem (client/src/lib/chat/remindMessage.ts + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/remindMessage.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const HOUR = 3_600_000;
// ---- tempos
assert.equal(m.remindDelay("1h"), HOUR);
assert.equal(m.remindDelay("3h"), 3 * HOUR);
const at = (h, mi = 0) => new Date(2026, 11, 31, h, mi, 0, 0); // 31/12/2026 no relógio do aparelho
assert.equal(m.remindDelay("tomorrow", at(14, 0)), 19 * HOUR, "14h -> 9h do dia seguinte");
assert.equal(m.remindDelay("tomorrow", at(23, 59)), 9 * HOUR + 60_000, "quase meia-noite");
assert.equal(m.remindDelay("tomorrow", at(0, 0)), 33 * HOUR, "meia-noite: ainda é amanhã, não daqui a 9h");
assert.equal(m.remindDelay("tomorrow", at(8, 0)), 25 * HOUR, "de manhã cedo: amanhã mesmo, não hoje às 9h");
assert.equal(m.untilTomorrowMorning(new Date(2027, 0, 31, 20, 0)), 13 * HOUR, "vira o mês (31/01 -> 01/02)");
assert.ok(m.untilTomorrowMorning(new Date(2026, 11, 31, 12)) > 0);
assert.deepEqual(m.REMIND_CHOICES.map((c) => c.id), ["1h", "3h", "tomorrow"]);
// o servidor aceita de 10 s a 1 ano: todas as escolhas cabem
for (const c of m.REMIND_CHOICES) { const d = m.remindDelay(c.id, at(12)); assert.ok(d >= 10_000 && d <= 365 * 24 * HOUR, c.id); }

// ---- texto
assert.equal(m.remindText({ authorName: "Ana", body: "leva o bolo" }), 'Mensagem de Ana: "leva o bolo"');
assert.equal(m.remindText({ authorName: "Ana", body: "  muito\n\n  espaço   aqui  " }), 'Mensagem de Ana: "muito espaço aqui"', "espaços e quebras viram um espaço");
assert.equal(m.remindText({ authorName: "Ana", body: "", sticker: "s:oi" }), 'Mensagem de Ana: "figurinha"');
assert.equal(m.remindText({ authorName: "Ana", body: "", attachment: { kind: "image" } }), 'Mensagem de Ana: "foto"');
assert.equal(m.remindText({ authorName: "Ana", body: "", attachment: { kind: "video" } }), 'Mensagem de Ana: "vídeo"');
assert.equal(m.remindText({ authorName: "Ana", body: "   " }), 'Mensagem de Ana: "mensagem"');
assert.equal(m.remindText({ authorName: "Ana", body: "oi", sticker: "s:oi" }), 'Mensagem de Ana: "oi"', "o texto vale mais que a figurinha");
const long = m.remindText({ authorName: "Ana", body: "x".repeat(500) });
assert.ok(long.length <= 200, "cabe no limite do servidor: " + long.length);
assert.ok(long.endsWith('…"'), "termina com reticências dentro das aspas");
assert.ok(long.startsWith('Mensagem de Ana: "xxx'));
assert.equal(m.remindText({ authorName: "Ana", body: "y".repeat(200 - 'Mensagem de Ana: ""'.length) }).length, 200, "exatamente no limite não corta");
assert.ok(!m.remindText({ authorName: "Ana", body: "y".repeat(200 - 'Mensagem de Ana: ""'.length) }).includes("…"));
assert.ok(m.remindText({ authorName: "Ana", body: "y".repeat(200 - 'Mensagem de Ana: ""'.length + 1) }).includes("…"), "um a mais corta");
// nome gigante: nunca passa de 200
const huge = m.remindText({ authorName: "N".repeat(300), body: "oi" });
assert.ok(huge.length <= 200 && huge.endsWith("…"), "nome enorme: " + huge.length);
assert.equal(m.REMIND_TEXT_MAX, 200);

// ---- frases
assert.equal(m.remindConfirmation("1h"), "Pronto, eu lembro você em 1 hora.");
assert.equal(m.remindConfirmation("3h"), "Pronto, eu lembro você em 3 horas.");
assert.equal(m.remindConfirmation("tomorrow"), "Pronto, eu lembro você amanhã às 9h.");

// ---- ligação
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /createReminder\(channelId, remindText\(message\), remindDelay\(choice\)\)/);
assert.match(panel, /onRemind=\{threadId \|\| restriction === "blocked" \? undefined/, "não em tópico nem bloqueado");
assert.match(panel, /canRemind: !!onRemind/);
assert.match(panel, /action\.slice\("remind-"\.length\) as RemindChoice/);
assert.match(panel, /setInfo\(remindConfirmation\(choice\)\)/);
const menu = await read("components/chat/MessageContextMenu.tsx");
assert.match(menu, /\(openGroup\?\.children \?\? items\)\.map/);
const mm = await read("lib/chat/messageMenu.ts");
assert.match(mm, /REMIND_CHOICES\.map\(/, "uma lista só de escolhas");

console.log("routes83 ok");
