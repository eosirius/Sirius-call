// Horário silencioso no client (lib/notify/quiet.ts) tem que dar a MESMA resposta do servidor, e o som/aviso nativo o respeitam.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { isQuietAt } from "../.test-build/notify/quiet.js";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
async function load(rel) {
  const src = (await readFile(new URL(rel, CLIENT), "utf8")).replace(/^import .*$/gm, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}
const { isQuietNow, parseClock, formatClock } = await load("lib/notify/quiet.ts");

// paridade com o servidor: faixas variadas x momentos a cada 7 minutos ao longo de dois dias
const bands = [{ from: 0, to: 1 }, { from: 1380, to: 420 }, { from: 540, to: 1020 }, { from: 1439, to: 0 }, { from: 0, to: 1439 }, { from: 420, to: 1380 }, { from: 180, to: 179 }];
const t0 = Date.UTC(2026, 11, 30, 0, 0);
let checked = 0;
for (const band of bands) for (let m = 0; m < 2 * 1440; m += 7) {
  const now = t0 + m * 60000;
  assert.equal(isQuietNow(band, now), isQuietAt(band, now), `${JSON.stringify(band)} @${m}`);
  checked++;
}
assert.ok(checked > 2800);
// e cada fronteira exata (minuto antes, no minuto e depois) de cada faixa, em qualquer hora do dia
for (const band of bands) for (const edge of [band.from, band.to]) for (let d = -1; d <= 1; d++) {
  const local = (edge + d + 1440) % 1440;
  const now = Date.UTC(2026, 11, 31, 3, 0) + local * 60000; // 00:00 de Brasília + minutos
  assert.equal(isQuietNow(band, now), isQuietAt(band, now), `fronteira ${JSON.stringify(band)} ${local}`);
}
assert.equal(isQuietNow(undefined, t0), false);
assert.equal(isQuietNow(null, t0), false);

// relógio
assert.equal(parseClock("23:00"), 1380);
assert.equal(parseClock("07:05"), 425);
assert.equal(parseClock("7:05"), 425);
assert.equal(parseClock("00:00"), 0);
assert.equal(parseClock("24:00"), null);
assert.equal(parseClock("12:60"), null);
assert.equal(parseClock(""), null);
assert.equal(parseClock("abc"), null);
assert.equal(parseClock("12:5"), null);
assert.equal(formatClock(1380), "23:00");
assert.equal(formatClock(425), "07:05");
assert.equal(formatClock(0), "00:00");
for (const v of [0, 59, 60, 425, 1380, 1439]) assert.equal(parseClock(formatClock(v)), v);

// ligação: o "Não perturbar" do app (som e aviso do desktop) passa a olhar o horário
const src = (f) => readFile(new URL(f, CLIENT), "utf8");
const self = await src("lib/presence/self.ts");
assert.ok(self.includes('current === "dnd" || isQuietNow(getNotifyPrefs().quiet, now)'));
const tab = await src("components/settings/NotificationsTab.tsx");
assert.ok(tab.includes("Horário silencioso") && tab.includes("save({ quiet:"));
const api = await src("lib/api.ts");
assert.ok(api.includes("quiet?: { from: number; to: number } | null;"));
console.log("routes54 ok");
