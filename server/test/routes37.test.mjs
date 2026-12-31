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
for (const file of ["soundboard/catalog.ts", "soundboard/limits.ts", "soundboard/files.ts", "soundboard/hints.ts", "call/signals.ts"]) {
  const source = await readFile(new URL(file, clientLib), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText.replace(/from "(\.[^"]+)"/g, 'from "$1.js"');
  const target = path.join(out, file.replace(/\.ts$/, ".js"));
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, js);
}
const load = (f) => import(pathToFileURL(path.join(out, f)).href);
const { BOARD_SOUNDS, BOARD_IDS, EARNED_IDS, EARNED_SOUND_LIST, ALL_SOUNDS, canUseSound, isBoardId, boardSound, boardDuration, BOARD_MAX_SECONDS } = await load("soundboard/catalog.js");
const { soundProgress, lockedHint } = await load("soundboard/hints.js");
const { BOARD_LIMITS, canSend, createReceiveGate } = await load("soundboard/limits.js");
const { SOUND_FILE_LIMITS, SOUND_FILE_DIR, soundFileUrls, isCustomSoundId, sniffSoundFile, mp3Seconds, oggSeconds, checkSoundFile, playableSeconds } = await load("soundboard/files.js");
const { encodeSignal, decodeSignal, SIGNAL_TOPIC, REACTION_EMOJIS } = await load("call/signals.js");

// ================= catálogo =================
assert.equal(BOARD_SOUNDS.length, 12, "12 sons básicos (sintetizados)");
assert.equal(EARNED_SOUND_LIST.length, 27, "27 sons de conquista");
assert.equal(BOARD_IDS.length, 39, "39 ids no total");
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
// sons de conquista: arquivo sempre, nenhuma camada sintetizada, e só tocam para quem abriu
assert.equal(ALL_SOUNDS.length, 39);
for (const s of EARNED_SOUND_LIST) {
  assert.equal(s.earned, true, s.id); assert.deepEqual(s.layers, [], `${s.id} não tem versão sintetizada`);
  assert.match(s.id, /^[a-z0-9]{3,14}$/, `id de ${s.label}`); assert.ok(s.label.length >= 2 && s.label.length <= 24, `rótulo de ${s.id}`); assert.ok([...s.emoji].length >= 1, `emoji de ${s.id}`);
  assert.equal(boardDuration(s), 0, `${s.id}: a duração vem do arquivo`);
  assert.equal(BOARD_SOUNDS.some((b) => b.id === s.id), false, "não repete id de som básico");
}
assert.equal(BOARD_SOUNDS.every((b) => !b.earned), true, "os básicos são livres");
assert.deepEqual([...EARNED_IDS].sort(), EARNED_SOUND_LIST.map((s) => s.id).sort());
{
  const open = new Set(["cr7bomdia"]);
  assert.equal(canUseSound("airhorn", new Set()), true, "básico é livre");
  assert.equal(canUseSound("cr7bomdia", open), true, "aberto");
  assert.equal(canUseSound("faaah", open), false, "trancado");
  assert.equal(canUseSound("nada", open), false, "id desconhecido");
  assert.equal(canUseSound("airhorn", new Set(["faaah"])), true);
}
// textos da trava
assert.equal(soundProgress("messages", 2, 5), "2 de 5 mensagens"); assert.equal(soundProgress("messages", 0, 1), "0 de 1 mensagem");
assert.equal(soundProgress("activeDays", 1, 1), "1 de 1 dia"); assert.equal(soundProgress("activeDays", 2, 5), "2 de 5 dias");
assert.equal(soundProgress("callSeconds", 150, 300), "2 de 5 minutos"); assert.equal(soundProgress("watchSeconds", 59, 60), "0 de 1 minuto");
assert.equal(soundProgress("messages", 99, 5), "5 de 5 mensagens", "nunca passa da meta"); assert.equal(soundProgress("messages", -3, 5), "0 de 5 mensagens");
assert.equal(lockedHint("Bom dia!", "Envie 1 mensagem.", "messages", 0, 1, false), "Bom dia!: Envie 1 mensagem. (0 de 1 mensagem)");
assert.match(lockedHint("Bom dia!", "Envie 1 mensagem.", "messages", 0, 1, true), /crie uma conta/);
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

// ================= arquivos de som (client/public/soundboard) =================
// Os mesmos limites do Discord: 5,2 s, 512 KB, MP3 ou OGG.
assert.equal(SOUND_FILE_LIMITS.maxSeconds, 5.2); assert.equal(SOUND_FILE_LIMITS.maxBytes, 512 * 1024); assert.deepEqual([...SOUND_FILE_LIMITS.kinds], ["mp3", "ogg"]);
assert.equal(SOUND_FILE_DIR, "/soundboard/"); assert.deepEqual(soundFileUrls("airhorn"), ["/soundboard/airhorn.mp3", "/soundboard/airhorn.ogg"]);
assert.equal(boardSound("coin").emoji, "💰", "a moeda não usa o emoji que quebra no Windows");
for (const good of ["c-abc123", "c-0123456789abcdef0123"]) assert.equal(isCustomSoundId(good), true, good);
for (const bad of ["airhorn", "c-", "c-ab", "C-abc123", "c-abc 123", "c-abc123/../x", "c-".padEnd(40, "a"), 5, null, {}]) assert.equal(isCustomSoundId(bad), false, `recusa ${JSON.stringify(bad)}`);
assert.equal(isBoardId("c-abc123"), false, "os sinais ainda só aceitam os ids do catálogo (sons personalizados não existem no servidor)");

const mp3Frames = (frames, { id3 = false, tail = 0 } = {}) => {
  const frame = new Uint8Array(417); frame.set([0xff, 0xfb, 0x90, 0x00]); // MPEG-1 camada 3, 128 kbps, 44,1 kHz: 1152 amostras e 417 bytes por quadro
  const head = id3 ? new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 20, ...new Array(20).fill(0)]) : new Uint8Array(0);
  const out = new Uint8Array(head.length + frame.length * frames + tail); out.set(head);
  for (let i = 0; i < frames; i++) out.set(frame, head.length + i * frame.length);
  return out;
};
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.01, `${msg}: ${a} != ${b}`);
near(mp3Seconds(mp3Frames(100)), (100 * 1152) / 44100, "100 quadros de MP3");
near(mp3Seconds(mp3Frames(100, { id3: true })), (100 * 1152) / 44100, "MP3 com tag ID3 na frente");
near(mp3Seconds(mp3Frames(100, { tail: 128 })), (100 * 1152) / 44100, "MP3 com lixo (tag ID3v1) no fim");
assert.equal(mp3Seconds(new Uint8Array(500)), null); assert.equal(mp3Seconds(new TextEncoder().encode("<html>nao sou mp3</html>")), null);

const ogg = (header, granule, last = true) => {
  const page = (type, gran, packet) => { const p = new Uint8Array(27 + 1 + packet.length); p.set([0x4f, 0x67, 0x67, 0x53, 0, type]); new DataView(p.buffer).setUint32(6, gran % 4294967296, true); new DataView(p.buffer).setUint32(10, Math.floor(gran / 4294967296), true); p[26] = 1; p[27] = packet.length; p.set(packet, 28); return p; };
  const first = page(2, 0, header), end = page(last ? 4 : 0, granule, new Uint8Array(20));
  const out = new Uint8Array(first.length + end.length); out.set(first); out.set(end, first.length); return out;
};
const vorbis = new Uint8Array(30); vorbis.set([0x01, ...[..."vorbis"].map((c) => c.charCodeAt(0))]); new DataView(vorbis.buffer).setUint32(12, 44100, true);
const opus = new Uint8Array(19); opus.set([..."OpusHead"].map((c) => c.charCodeAt(0))); new DataView(opus.buffer).setUint16(10, 312, true);
near(oggSeconds(ogg(vorbis, 44100 * 3)), 3, "OGG Vorbis de 3 s"); near(oggSeconds(ogg(opus, 48000 * 2 + 312)), 2, "OGG Opus de 2 s (sem o pre-skip)");
near(oggSeconds(ogg(vorbis, 44100 * 5 + 4294967296 * 0)), 5, "granule grande"); assert.equal(oggSeconds(ogg(new Uint8Array(30), 100)), null, "OGG sem cabeçalho conhecido");
assert.equal(oggSeconds(new Uint8Array(10)), null);

assert.equal(sniffSoundFile(mp3Frames(2)), "mp3"); assert.equal(sniffSoundFile(mp3Frames(2, { id3: true })), "mp3"); assert.equal(sniffSoundFile(ogg(vorbis, 1)), "ogg");
for (const bad of ["<!doctype html>", "<html>", "RIFF....WAVE", "\x89PNG\r\n", "", "abc"]) assert.equal(sniffSoundFile(new TextEncoder().encode(bad)), null, `recusa ${JSON.stringify(bad)}`);

assert.deepEqual(checkSoundFile(mp3Frames(100), "mp3").ok, true); assert.equal(checkSoundFile(mp3Frames(100), ".MP3").ok, true, "extensão com ponto e maiúscula");
assert.equal(checkSoundFile(mp3Frames(100), "ogg").reason, "bad-type", "extensão que não combina com o conteúdo"); assert.equal(checkSoundFile(ogg(vorbis, 44100), "mp3").reason, "bad-type");
assert.equal(checkSoundFile(new Uint8Array(0)).reason, "empty"); assert.equal(checkSoundFile(new TextEncoder().encode("<html>x</html>")).reason, "bad-type");
assert.equal(checkSoundFile(mp3Frames(500)).reason, "too-long", "500 quadros = 13 s"); near(checkSoundFile(mp3Frames(500)).seconds, (500 * 1152) / 44100, "diz quanto tem");
assert.equal(checkSoundFile(mp3Frames(198)).ok, true, "5,17 s cabe"); assert.equal(checkSoundFile(mp3Frames(210)).reason, "too-long", "5,5 s não cabe");
assert.equal(checkSoundFile(mp3Frames(1500)).reason, "too-big", "passou de 512 KB");
{ const edge = new Uint8Array(SOUND_FILE_LIMITS.maxBytes); edge.set(mp3Frames(1)); assert.notEqual(checkSoundFile(edge).reason, "too-big", "exatamente 512 KB ainda é permitido"); const over = new Uint8Array(SOUND_FILE_LIMITS.maxBytes + 1); over.set(mp3Frames(1)); assert.equal(checkSoundFile(over).reason, "too-big"); }
assert.equal(checkSoundFile(ogg(vorbis, 44100 * 6)).reason, "too-long"); assert.equal(checkSoundFile(ogg(vorbis, 44100 * 5)).ok, true);
assert.equal(checkSoundFile(ogg(vorbis, 0xffffffff + 4294967296 * 0xffffffff)).ok, false, "duração ilegível não passa");
assert.equal(playableSeconds(1.5), 1.5); assert.equal(playableSeconds(8), 5.2); assert.equal(playableSeconds(-1), 0); assert.equal(playableSeconds(5.2), 5.2);

// o motor, o site e o script de conferência estão ligados
const engine = await readFile(new URL("soundboard/engine.ts", clientLib), "utf8");
for (const piece of ["soundFileUrls(id)", "sniffSoundFile(", "SOUND_FILE_LIMITS.maxBytes", "playableSeconds(buffer.duration)", "for (const layer of sound.layers) playLayer(", "BOARD_IDS.includes(id)"]) assert.ok(engine.includes(piece), `engine confere: ${piece}`);
assert.ok(call.includes("preloadBoardSounds()"), "a chamada baixa os arquivos em segundo plano");
const site = await readFile(new URL("../src/http/staticSite.ts", import.meta.url), "utf8"); assert.ok(site.includes('".mp3": "audio/mpeg"') && site.includes('".ogg": "audio/ogg"'), "o servidor entrega .mp3 e .ogg com o tipo certo");
const pkg = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")); assert.equal(pkg.scripts["check:soundboard"], "node scripts/check-soundboard.mjs");
const readme = await readFile(new URL("../../client/public/soundboard/LEIA-ME.txt", import.meta.url), "utf8");
for (const id of BOARD_IDS) assert.ok(readme.includes(`${id}.mp3`), `o LEIA-ME lista ${id}`);
console.log(JSON.stringify({ msg: "routes37 ok" }));
