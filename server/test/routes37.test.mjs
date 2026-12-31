import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Soundboard da chamada: o lado do app que não depende de tela (catálogo, sinais e limites). O servidor não participa: os sinais
// vão pelo canal de dados do LiveKit. Os arquivos .ts do client são compilados aqui (typescript do próprio projeto) para uma
// pasta temporária e importados, então o teste roda o código de verdade, não uma cópia.
const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
const clientLib = new URL("../../client/src/lib/", import.meta.url);
const out = await mkdtemp(path.join(os.tmpdir(), "e37-"));
await writeFile(path.join(out, "package.json"), '{"type":"module"}');
for (const file of ["soundboard/catalog.ts", "soundboard/limits.ts", "call/signals.ts"]) {
  const source = await readFile(new URL(file, clientLib), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText.replace(/from "(\.[^"]+)"/g, 'from "$1.js"');
  const target = path.join(out, file.replace(/\.ts$/, ".js"));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, js);
}
const load = (f) => import(pathToFileURL(path.join(out, f)).href);
const { BOARD_SOUNDS, BOARD_IDS, isBoardId, boardSound, boardDuration, BOARD_MAX_SECONDS } = await load("soundboard/catalog.js");
const { BOARD_LIMITS, canSend, createReceiveGate } = await load("soundboard/limits.js");
const { encodeSignal, decodeSignal, SIGNAL_TOPIC, REACTION_EMOJIS } = await load("call/signals.js");

// ================= catálogo =================
assert.equal(BOARD_SOUNDS.length, 12, "12 sons");
assert.equal(new Set(BOARD_IDS).size, BOARD_IDS.length, "ids únicos");
for (const s of BOARD_SOUNDS) {
  assert.match(s.id, /^[a-z]{3,12}$/, `id de ${s.label}`); assert.ok(s.label.length >= 2 && s.label.length <= 16, `rótulo de ${s.id}`); assert.ok([...s.emoji].length >= 1 && [...s.emoji].length <= 2, `emoji de ${s.id}`);
  assert.ok(s.layers.length >= 1 && s.layers.length <= 80, `camadas de ${s.id}`);
  assert.ok(boardDuration(s) <= BOARD_MAX_SECONDS, `${s.id} dura ${boardDuration(s).toFixed(2)} s (máximo ${BOARD_MAX_SECONDS})`);
  for (const l of s.layers) {
    assert.ok(l.at >= 0 && l.dur > 0.01 && l.gain > 0 && l.gain <= 0.55, `${s.id}: camada fora dos limites ${JSON.stringify(l)}`);
    if (l.kind === "tone") { assert.ok(l.from >= 20 && l.from <= 9000 && l.to >= 20 && l.to <= 9000, `${s.id}: frequência`); assert.ok(["sine", "square", "sawtooth", "triangle"].includes(l.wave)); }
    else { assert.ok(l.freq >= 20 && l.freq <= 12000 && (l.freqTo === undefined || (l.freqTo >= 20 && l.freqTo <= 12000)), `${s.id}: filtro`); assert.ok(["lowpass", "highpass", "bandpass"].includes(l.filter)); }
  }
  // Sem estourar: a soma dos ganhos das camadas que tocam juntas fica abaixo de 1 (senão o som distorce no volume máximo).
  const marks = [...new Set(s.layers.flatMap((l) => [l.at, l.at + l.dur / 2]))];
  const peak = Math.max(...marks.map((t) => s.layers.filter((l) => l.at <= t && t < l.at + l.dur).reduce((sum, l) => sum + l.gain, 0)));
  assert.ok(peak <= 1.05, `${s.id}: ganho somado ${peak.toFixed(2)} pode estourar`);
}
assert.equal(boardSound("airhorn").label, "Buzina"); assert.equal(boardSound("nada"), null); assert.equal(boardSound("__proto__"), null);
// os sons são iguais em qualquer aparelho (nada de Math.random no catálogo)
const again = await import(pathToFileURL(path.join(out, "soundboard/catalog.js")).href + "?x=1");
assert.deepEqual(again.BOARD_SOUNDS, BOARD_SOUNDS, "catálogo determinístico");
for (const bad of ["", "AIRHORN", "air horn", "__proto__", "constructor", "toString", 1, null, undefined, {}, [], ["airhorn"], "airhorn\0"]) assert.equal(isBoardId(bad), false, `recusa ${JSON.stringify(bad)}`);
for (const id of BOARD_IDS) assert.equal(isBoardId(id), true);

// ================= sinais =================
assert.equal(SIGNAL_TOPIC, "sirius-call", "o mesmo tópico da mão levantada e das reações");
const sig = (obj) => decodeSignal(new TextEncoder().encode(JSON.stringify(obj)));
for (const id of BOARD_IDS) { assert.deepEqual(decodeSignal(encodeSignal({ t: "sound", id })), { t: "sound", id }, id); assert.ok(encodeSignal({ t: "sound", id }).byteLength <= 80, "cabe no limite de 80 bytes"); }
assert.equal(sig({ t: "sound", id: "nada" }), null, "id desconhecido"); assert.equal(sig({ t: "sound" }), null); assert.equal(sig({ t: "sound", id: 1 }), null); assert.equal(sig({ t: "sound", id: ["airhorn"] }), null); assert.equal(sig({ t: "sound", id: "__proto__" }), null);
assert.equal(sig({ t: "sound", id: "airhorn".padEnd(200, "x") }), null, "grande demais");
assert.deepEqual(sig({ t: "sound", id: "ding", extra: "x" }), { t: "sound", id: "ding" }, "campos a mais são ignorados e não passam adiante");
assert.deepEqual(sig({ t: "hand", on: true }), { t: "hand", on: true }, "a mão levantada continua igual"); assert.deepEqual(sig({ t: "react", emoji: REACTION_EMOJIS[0] }), { t: "react", emoji: REACTION_EMOJIS[0] }); assert.equal(sig({ t: "react", emoji: "💣" }), null);
assert.equal(decodeSignal(new Uint8Array(0)), null); assert.equal(decodeSignal(new TextEncoder().encode("{")), null); assert.equal(sig(null), null); assert.equal(sig(5), null);

// ================= limites =================
assert.equal(canSend(0, 1_000_000), true, "primeira vez"); assert.equal(canSend(1000, 1000 + BOARD_LIMITS.sendGapMs - 1), false); assert.equal(canSend(1000, 1000 + BOARD_LIMITS.sendGapMs), true);
{
  const gate = createReceiveGate(); let t = 100_000;
  assert.equal(gate.accept("ana", t), true);
  assert.equal(gate.accept("ana", t + BOARD_LIMITS.senderGapMs - 1), false, "rápido demais, a mesma pessoa");
  assert.equal(gate.accept("ana", t + BOARD_LIMITS.senderGapMs), true);
  assert.equal(gate.accept("ana", t + 2 * BOARD_LIMITS.senderGapMs), true);
  assert.equal(gate.accept("ana", t + 3 * BOARD_LIMITS.senderGapMs), true, "4º dentro da janela");
  assert.equal(gate.accept("ana", t + 4 * BOARD_LIMITS.senderGapMs), false, "5º em 10 s: barrado");
  assert.equal(gate.accept("bia", t + 4 * BOARD_LIMITS.senderGapMs), true, "outra pessoa não é afetada pelo limite da Ana");
  assert.equal(gate.accept("ana", t + BOARD_LIMITS.windowMs + 10), true, "passou a janela, volta");
  gate.forget("ana"); assert.equal(gate.accept("ana", t + BOARD_LIMITS.windowMs + 11), true, "esquecer a pessoa zera o contador dela");
}
{
  const gate = createReceiveGate(); const t = 500_000;
  assert.equal(["a", "b", "c", "d", "e"].map((who) => gate.accept(who, t)).filter(Boolean).length, BOARD_LIMITS.overall, "no máximo 3 sons de todo mundo juntos");
  assert.equal(gate.accept("f", t + BOARD_LIMITS.overallWindowMs - 1), false); assert.equal(gate.accept("f", t + BOARD_LIMITS.overallWindowMs), true);
}
// quem manda é barrado antes de gastar um "slot" do porteiro: recusas não contam
{ const gate = createReceiveGate(); const t = 900_000; gate.accept("x", t); for (let i = 1; i < 50; i++) gate.accept("x", t + i); assert.equal(gate.accept("x", t + BOARD_LIMITS.senderGapMs), true, "tentativas barradas não prolongam o bloqueio"); }

// ================= o app usa as barreiras =================
const call = await readFile(new URL("../components/call/CallSignals.tsx", clientLib), "utf8");
for (const piece of ["permissions?.canPublish === false", "settings.listen", "deafenedRef.current", "getVoicePref(accountIdOfIdentity(who)).muted", "gate.current.accept(", "canSend(lastBoard.current"]) assert.ok(call.includes(piece), `CallSignals confere: ${piece}`);
const settings = await readFile(new URL("soundboard/settings.ts", clientLib), "utf8"); assert.ok(settings.includes('"discord-lite:soundboard"'), "chave com o prefixo de sempre");
const tray = await readFile(new URL("../components/call/ReactionTray.tsx", clientLib), "utf8"); assert.ok(tray.includes("<Soundboard />"), "o soundboard está na bandeja de reações");
const board = await readFile(new URL("../components/call/Soundboard.tsx", clientLib), "utf8"); assert.ok(board.includes("permissions?.canPublish"), "quem não fala não solta sons");
console.log(JSON.stringify({ msg: "routes37 ok" }));
