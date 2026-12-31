// Apertar para falar (client/src/lib/voice/ptt.ts): leitura das escolhas, teclas, e o controlador tecla -> microfone.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const store = new Map(); let broken = false; const events = [];
globalThis.window = {
  localStorage: { getItem: (k) => { if (broken) throw new Error("x"); return store.has(k) ? store.get(k) : null; }, setItem: (k, v) => { if (broken) throw new Error("x"); store.set(k, String(v)); } },
  dispatchEvent: (e) => { events.push(e.type); return true; }, addEventListener: () => {}, removeEventListener: () => {},
};
globalThis.Event = class { constructor(type) { this.type = type; } };
const src = await readFile(new URL("lib/voice/ptt.ts", CLIENT), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const P = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const { DEFAULT_PTT, parsePttSettings, isAllowedKey, isModifierKey, keyLabel, isTypingTarget, loadPtt, savePtt, pttSnapshot, createPushToTalk, RELEASE_OPTIONS } = P;

// ---- teclas
for (const ok of ["KeyV", "Space", "Backquote", "F5", "ControlLeft", "AltRight", "Digit1", "Numpad3", "CapsLock", "ArrowUp"]) assert.equal(isAllowedKey(ok), true, ok);
for (const bad of ["Escape", "Tab", "Enter", "NumpadEnter", "MetaLeft", "MetaRight", "ContextMenu", "", "Unidentified", "Key V", "a".repeat(30), 5, null, undefined, "Key-V"]) assert.equal(isAllowedKey(bad), false, String(bad));
assert.equal(isModifierKey("ControlLeft"), true); assert.equal(isModifierKey("ShiftRight"), true); assert.equal(isModifierKey("KeyV"), false);
assert.equal(keyLabel("KeyV"), "V"); assert.equal(keyLabel("Digit5"), "5"); assert.equal(keyLabel("Numpad7"), "Num 7"); assert.equal(keyLabel("Space"), "Espaço");
assert.equal(keyLabel("ControlLeft"), "Ctrl esquerdo"); assert.equal(keyLabel("F9"), "F9"); assert.equal(keyLabel("Backquote"), "`"); assert.equal(keyLabel("ArrowLeft"), "Seta para a esquerda");

// ---- campo de texto
assert.equal(isTypingTarget({ nodeName: "INPUT" }), true); assert.equal(isTypingTarget({ nodeName: "textarea" }), true); assert.equal(isTypingTarget({ nodeName: "SELECT" }), true);
assert.equal(isTypingTarget({ nodeName: "DIV", isContentEditable: true }), true); assert.equal(isTypingTarget({ nodeName: "DIV", isContentEditable: false }), false);
assert.equal(isTypingTarget({ nodeName: "BUTTON" }), false); assert.equal(isTypingTarget(null), false); assert.equal(isTypingTarget(undefined), false); assert.equal(isTypingTarget({}), false);

// ---- parsePttSettings
assert.deepEqual(parsePttSettings(null), DEFAULT_PTT); assert.deepEqual(parsePttSettings("x"), DEFAULT_PTT); assert.deepEqual(parsePttSettings(5), DEFAULT_PTT);
assert.equal(DEFAULT_PTT.enabled, false, "vem desligado"); assert.equal(DEFAULT_PTT.code, "KeyV");
assert.deepEqual(parsePttSettings({ enabled: true, code: "Space", releaseMs: 500 }), { enabled: true, code: "Space", releaseMs: 500 });
assert.equal(parsePttSettings({ enabled: "true" }).enabled, false, "só true de verdade liga"); assert.equal(parsePttSettings({ enabled: 1 }).enabled, false);
assert.equal(parsePttSettings({ code: "Escape" }).code, "KeyV", "tecla proibida volta ao padrão"); assert.equal(parsePttSettings({ code: 5 }).code, "KeyV");
assert.equal(parsePttSettings({ releaseMs: -50 }).releaseMs, 0, "mínimo"); assert.equal(parsePttSettings({ releaseMs: 99999 }).releaseMs, 2000, "máximo");
assert.equal(parsePttSettings({ releaseMs: 123.6 }).releaseMs, 124); assert.equal(parsePttSettings({ releaseMs: NaN }).releaseMs, 200); assert.equal(parsePttSettings({ releaseMs: "300" }).releaseMs, 200);
assert.deepEqual([...RELEASE_OPTIONS], [0, 200, 500, 1000]);

// ---- armazenamento
assert.deepEqual(loadPtt(), DEFAULT_PTT); assert.equal(loadPtt(), loadPtt(), "sem nada guardado devolve o mesmo objeto (não redesenha à toa)");
savePtt({ enabled: true, code: "KeyB", releaseMs: 1000 });
assert.deepEqual(loadPtt(), { enabled: true, code: "KeyB", releaseMs: 1000 }); assert.equal(events.at(-1), "discord-lite:push-to-talk-changed");
assert.equal(pttSnapshot(), JSON.stringify({ enabled: true, code: "KeyB", releaseMs: 1000 }));
savePtt({ enabled: true, code: "Escape", releaseMs: 7 }); assert.equal(loadPtt().code, "KeyV", "ao gravar também limpa"); 
store.set("discord-lite:push-to-talk", "{ quebrado"); assert.deepEqual(loadPtt(), DEFAULT_PTT, "JSON quebrado");
broken = true; savePtt({ enabled: true, code: "KeyZ", releaseMs: 0 }); assert.equal(loadPtt().code, "KeyZ", "sem armazenamento vale até recarregar"); broken = false;

// ---- controlador
function rig({ enabled = true, code = "KeyV", releaseMs = 200, canSpeak = true } = {}) {
  const log = []; const settings = { enabled, code, releaseMs }; const state = { canSpeak }; const stats = { now: 0, max: 0 };
  let now = 0, id = 0; const jobs = new Map();
  const timers = { setTimeout: (fn, ms) => { jobs.set(++id, { at: now + ms, fn }); return id; }, clearTimeout: (i) => jobs.delete(i) };
  const advance = (ms) => { now += ms; for (const [i, j] of [...jobs]) if (j.at <= now) { jobs.delete(i); j.fn(); } };
  const c = createPushToTalk({ getSettings: () => settings, canSpeak: () => state.canSpeak, setMic: async (open) => { log.push(open); stats.now++; stats.max = Math.max(stats.max, stats.now); await new Promise((r) => setTimeout(r, 1)); stats.now--; }, timers });
  return { c, log, settings, state, stats, advance, jobs, settle: () => new Promise((r) => setTimeout(r, 15)) };
}
const key = (code = "KeyV", extra = {}) => ({ code, target: { nodeName: "BODY" }, ...extra });
{ // apertar abre, soltar fecha só depois do atraso
  const r = rig(); assert.equal(r.c.keyDown(key()), true); await r.settle(); assert.deepEqual(r.log, [true]); assert.equal(r.c.isHeld(), true);
  assert.equal(r.c.keyUp(key()), true); await r.settle(); assert.deepEqual(r.log, [true], "ainda no atraso"); assert.equal(r.c.isHeld(), true);
  r.advance(199); await r.settle(); assert.deepEqual(r.log, [true]); r.advance(2); await r.settle(); assert.deepEqual(r.log, [true, false]); assert.equal(r.c.isHeld(), false);
}
{ // apertar de novo dentro do atraso cancela o fechamento
  const r = rig(); r.c.keyDown(key()); r.c.keyUp(key()); r.advance(100); r.c.keyDown(key()); r.advance(1000); await r.settle(); assert.deepEqual(r.log, [true], "continuou aberto, sem fechar e abrir"); assert.equal(r.jobs.size, 0);
}
{ // atraso zero fecha na hora
  const r = rig({ releaseMs: 0 }); r.c.keyDown(key()); r.c.keyUp(key()); await r.settle(); assert.deepEqual(r.log, [true, false]);
}
{ // tecla que repete não abre de novo
  const r = rig(); r.c.keyDown(key()); r.c.keyDown(key("KeyV", { repeat: true })); r.c.keyDown(key()); await r.settle(); assert.deepEqual(r.log, [true], "segurar a tecla abre uma vez só");
}
{ // outra tecla, modo desligado, campo de texto, composição, modificadores
  const r = rig(); assert.equal(r.c.keyDown(key("KeyB")), false); assert.equal(r.c.keyUp(key("KeyB")), false);
  for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) assert.equal(r.c.keyDown(key("KeyV", extra)), false, JSON.stringify(extra));
  assert.equal(r.c.keyDown({ code: "KeyV", target: { nodeName: "TEXTAREA" } }), false, "escrevendo no chat");
  assert.equal(r.c.keyDown(key("KeyV", { isComposing: true })), false);
  const off = rig({ enabled: false }); assert.equal(off.c.keyDown(key()), false); await off.settle(); assert.deepEqual(off.log, []);
  await r.settle(); assert.deepEqual(r.log, [], "nada disso abre o microfone");
}
{ // a própria tecla é um modificador (Ctrl): vale mesmo com ctrlKey ligado
  const r = rig({ code: "ControlLeft" }); assert.equal(r.c.keyDown({ code: "ControlLeft", ctrlKey: true, target: { nodeName: "BODY" } }), true); await r.settle(); assert.deepEqual(r.log, [true]);
}
{ // quem não pode falar (plateia, cargo, ensurdecido)
  const r = rig({ canSpeak: false }); assert.equal(r.c.keyDown(key()), false); await r.settle(); assert.deepEqual(r.log, [], "não abre");
  r.state.canSpeak = true; assert.equal(r.c.keyDown(key()), true); await r.settle(); assert.deepEqual(r.log, [true]);
}
{ // a janela perdeu o foco: fecha na hora, sem atraso, e cancela o relógio
  const r = rig(); r.c.keyDown(key()); r.c.release(); await r.settle(); assert.deepEqual(r.log, [true, false]); assert.equal(r.c.isHeld(), false);
  r.c.release(); await r.settle(); assert.deepEqual(r.log, [true, false], "soltar sem estar segurando não faz nada");
  const q = rig(); q.c.keyDown(key()); q.c.keyUp(key()); q.c.release(); assert.equal(q.jobs.size, 0, "sem relógio sobrando"); await q.settle(); assert.deepEqual(q.log, [true, false]);
}
{ // soltar uma tecla que não estava apertada
  const r = rig(); assert.equal(r.c.keyUp(key()), false); await r.settle(); assert.deepEqual(r.log, []);
}
{ // trocar a tecla enquanto fala: o "soltar" vale para a tecla nova (a antiga não solta)
  const r = rig(); r.c.keyDown(key()); r.settings.code = "KeyB"; assert.equal(r.c.keyUp(key("KeyV")), false, "KeyV não é mais a tecla"); r.c.release(); await r.settle(); assert.deepEqual(r.log, [true, false]);
}
{ // aperta e solta muito rápido, com o microfone ainda abrindo: nunca acontece corrida e termina fechado
  const r = rig({ releaseMs: 0 }); for (let i = 0; i < 5; i++) { r.c.keyDown(key()); r.c.keyUp(key()); } await r.settle(); await r.settle();
  assert.equal(r.stats.max, 1, "só uma troca do microfone por vez");
  assert.equal(r.log.at(-1), false, "termina fechado"); assert.ok(r.log.every((v, i) => i === 0 || v !== r.log[i - 1]), "nunca repete a mesma ordem em seguida: " + r.log.join());
}
{ // erro ao abrir o microfone não derruba o controlador
  const log = []; const c = createPushToTalk({ getSettings: () => ({ enabled: true, code: "KeyV", releaseMs: 0 }), canSpeak: () => true, setMic: async (o) => { log.push(o); throw new Error("sem permissão"); } });
  c.keyDown(key()); await new Promise((r) => setTimeout(r, 15)); c.keyUp(key()); await new Promise((r) => setTimeout(r, 15)); assert.deepEqual(log, [true, false]);
}
{ // dispose cancela o relógio
  const r = rig(); r.c.keyDown(key()); r.c.keyUp(key()); assert.equal(r.jobs.size, 1); r.c.dispose(); assert.equal(r.jobs.size, 0);
}

// ---- ligações
const bar = await readFile(new URL("components/ControlBar.tsx", CLIENT), "utf8");
assert.ok(bar.includes("() => maySpeak && !deafened"), "cargo, palco e ensurdecer mandam");
assert.ok(bar.includes("if (ptt.enabled && maySpeak) {"), "o botão só explica no modo apertar para falar");
assert.ok(bar.includes("ptt.enabled && isMicrophoneEnabled && !pttHeld.isHeld()"), "o microfone começa fechado e volta a fechar");
const hook = await readFile(new URL("hooks/usePushToTalk.ts", CLIENT), "utf8");
for (const needle of ['window.addEventListener("blur"', 'document.addEventListener("visibilitychange"', "controller.release()", "if (!settings.enabled)"]) assert.ok(hook.includes(needle), needle);
const tab = await readFile(new URL("components/settings/AudioVideoTab.tsx", CLIENT), "utf8");
assert.ok(tab.includes("<PushToTalkSection />"));
const section = await readFile(new URL("components/settings/PushToTalkSection.tsx", CLIENT), "utf8");
assert.ok(section.includes('e.code === "Escape"') && section.includes("isAllowedKey(e.code)"), "Esc cancela e tecla proibida é recusada");
assert.ok(!src.includes("livekit"), "ptt.ts não puxa o LiveKit");
console.log("routes63 ok");
