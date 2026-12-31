// "Você ficou X na chamada" ao voltar ao lobby (client/src/lib/call/summary.ts, App.tsx, JoinPage.tsx).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/call/summary.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const MIN = 60_000, H = 60 * MIN;
// formatCallLength
assert.equal(m.formatCallLength(0), "0 min");
assert.equal(m.formatCallLength(59_999), "0 min", "segundos sobrando não contam");
assert.equal(m.formatCallLength(MIN), "1 min");
assert.equal(m.formatCallLength(12 * MIN + 59_000), "12 min");
assert.equal(m.formatCallLength(59 * MIN), "59 min");
assert.equal(m.formatCallLength(H), "1 h", "hora cheia sem minutos");
assert.equal(m.formatCallLength(H + 5 * MIN), "1 h 05 min", "minutos com dois dígitos");
assert.equal(m.formatCallLength(H + 59 * MIN), "1 h 59 min");
assert.equal(m.formatCallLength(2 * H + 30 * MIN), "2 h 30 min");
assert.equal(m.formatCallLength(26 * H), "26 h", "mais de um dia continua em horas");
assert.equal(m.formatCallLength(-5000), "0 min");
assert.equal(m.formatCallLength(Number.NaN), "0 min");
assert.equal(m.formatCallLength(Number.POSITIVE_INFINITY), "0 min");
// callSummaryText
assert.equal(m.callSummaryText(MIN), "Você ficou 1 min na chamada.");
assert.equal(m.callSummaryText(59_999), null, "menos de 1 minuto não avisa");
assert.equal(m.callSummaryText(0), null);
assert.equal(m.callSummaryText(-1), null);
assert.equal(m.callSummaryText(Number.NaN), null);
assert.equal(m.callSummaryText(Number.POSITIVE_INFINITY), null);
assert.equal(m.callSummaryText(H + 5 * MIN), "Você ficou 1 h 05 min na chamada.");
assert.equal(m.SUMMARY_MIN_MS, 60_000);

// ligação
const app = await read("App.tsx");
assert.match(app, /if \(inCall && !wasInCall\.current\) startedAt\.current = Date\.now\(\)/, "marca a entrada");
assert.match(app, /if \(!inCall && wasInCall\.current\) \{/, "só ao sair de uma chamada");
assert.match(app, /if \(text && !noticeNow\.current\) setSummary\(text\)/, "o aviso de 'removido' tem prioridade");
assert.match(app, /callSummaryText\(Date\.now\(\) - startedAt\.current\)/);
assert.match(app, /info=\{summary\} onInfoShown=\{\(\) => setSummary\(null\)\}/);
const join = await read("pages/JoinPage.tsx");
assert.match(join, /show\(info, "info"\)/, "tom neutro, não vermelho");
assert.match(join, /onInfoShown\?\.\(\)/);

console.log("routes85 ok");
