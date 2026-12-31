// Conforto da chamada: qualidade da conexão (lib/call/quality.ts) e tela acesa (lib/call/wakeLock.ts).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
async function load(rel) {
  const src = (await readFile(new URL(rel, CLIENT), "utf8")).replace(/^import .*$/gm, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}
const { qualityView } = await load("lib/call/quality.ts");
const { keepScreenAwake, wakeLockSupported } = await load("lib/call/wakeLock.ts");
const { watchReconnecting, isReconnecting, RECONNECT_NOTICE_DELAY_MS } = await load("lib/call/connection.ts");

// ---- qualityView
const q = (v) => qualityView(v);
assert.deepEqual([q("excellent").bars, q("good").bars, q("poor").bars, q("lost").bars], [3, 2, 1, 0]);
assert.deepEqual([q("excellent").alert, q("good").alert, q("poor").alert, q("lost").alert], [false, false, true, true], "só ruim chama atenção");
assert.equal(q("unknown"), null); assert.equal(q(undefined), null); assert.equal(q(null), null); assert.equal(q(3), null); assert.equal(q(""), null);
assert.equal(q("toString"), null, "nome herdado do Object não vale"); assert.equal(q("__proto__"), null); assert.equal(q("constructor"), null);
assert.equal(q("EXCELLENT"), null, "o valor do LiveKit é exato");
for (const k of ["excellent", "good", "poor", "lost"]) {
  const v = q(k); assert.ok(v.label.startsWith("Conexão "), k); assert.ok(/^text-[a-z]+(-\d+)?$/.test(v.tone), `cor do tema, sem hex: ${v.tone}`);
}
assert.equal(new Set(["excellent", "good", "poor", "lost"].map((k) => q(k).label)).size, 4, "rótulos diferentes");
assert.notEqual(q("poor").tone, q("lost").tone, "fraca e perdida não têm a mesma cor");

// ---- tela acesa
function fake({ supported = true, visible = true, fail = false, slow = false } = {}) {
  const log = { requests: 0, releases: 0, listeners: new Set(), sentinels: [] };
  let release;
  const gate = new Promise((r) => (release = r));
  const nav = supported ? { wakeLock: { request: async (type) => {
    assert.equal(type, "screen"); log.requests++;
    if (slow) await gate;
    if (fail) throw new Error("negado");
    const s = { released: false, release: async () => { s.released = true; log.releases++; s.fire?.(); }, addEventListener: (_t, fn) => { s.fire = fn; } };
    log.sentinels.push(s); return s;
  } } } : {};
  const doc = { visibilityState: visible ? "visible" : "hidden", addEventListener: (_t, fn) => log.listeners.add(fn), removeEventListener: (_t, fn) => log.listeners.delete(fn) };
  const show = () => { doc.visibilityState = "visible"; [...log.listeners].forEach((fn) => fn()); };
  const hide = () => { doc.visibilityState = "hidden"; [...log.listeners].forEach((fn) => fn()); };
  return { nav, doc, log, show, hide, release };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

assert.equal(wakeLockSupported({}), false); assert.equal(wakeLockSupported({ wakeLock: {} }), false); assert.equal(wakeLockSupported(fake().nav), true);
{ const f = fake({ supported: false }); assert.equal(keepScreenAwake(f.nav, f.doc), null, "sem suporte: nada acontece"); assert.equal(f.log.listeners.size, 0); assert.equal(keepScreenAwake({ wakeLock: {} }, f.doc), null, "wakeLock sem request também não vale"); }
{ // pede ao começar e solta ao parar
  const f = fake(); const k = keepScreenAwake(f.nav, f.doc); await tick();
  assert.equal(f.log.requests, 1); assert.equal(f.log.sentinels[0].released, false);
  await k.stop(); assert.equal(f.log.sentinels[0].released, true); assert.equal(f.log.listeners.size, 0, "para de ouvir a aba");
  f.show(); await tick(); assert.equal(f.log.requests, 1, "depois de parar não pede mais");
}
{ // aba escondida: o navegador solta; ao voltar, pede de novo (uma vez só)
  const f = fake(); const k = keepScreenAwake(f.nav, f.doc); await tick();
  f.hide(); await f.log.sentinels[0].release(); await tick();
  f.show(); f.show(); await tick();
  assert.equal(f.log.requests, 2, "pediu de novo ao voltar, sem pedir em dobro");
  await k.stop(); assert.equal(f.log.sentinels[1].released, true);
}
{ // com a trava ainda ativa, voltar à aba não pede outra
  const f = fake(); const k = keepScreenAwake(f.nav, f.doc); await tick(); f.hide(); f.show(); await tick();
  assert.equal(f.log.requests, 1, "já segurando: não repete"); await k.stop();
}
{ // aba escondida ao começar: espera a aba aparecer
  const f = fake({ visible: false }); const k = keepScreenAwake(f.nav, f.doc); await tick();
  assert.equal(f.log.requests, 0, "escondida não pede"); f.show(); await tick(); assert.equal(f.log.requests, 1); await k.stop();
}
{ // pedido recusado: sem erro, e pede de novo na próxima volta à aba
  const f = fake({ fail: true }); const k = keepScreenAwake(f.nav, f.doc); await tick();
  assert.equal(f.log.requests, 1); f.hide(); f.show(); await tick(); assert.equal(f.log.requests, 2, "tenta de novo depois"); await k.stop();
}
{ // parou enquanto o navegador ainda respondia: a trava que chegar depois é solta
  const f = fake({ slow: true }); const k = keepScreenAwake(f.nav, f.doc); await tick();
  await k.stop(); f.release(); await tick(); await tick();
  assert.equal(f.log.sentinels.length, 1); assert.equal(f.log.sentinels[0].released, true, "solta mesmo chegando atrasada");
}
{ // dois pedidos juntos não acontecem
  const f = fake({ slow: true }); const k = keepScreenAwake(f.nav, f.doc); await tick(); f.hide(); f.show(); f.show(); await tick();
  assert.equal(f.log.requests, 1, "um pedido de cada vez"); f.release(); await tick(); await k.stop();
}
{ // parar duas vezes não quebra
  const f = fake(); const k = keepScreenAwake(f.nav, f.doc); await tick(); await k.stop(); await k.stop(); assert.equal(f.log.releases, 1);
}

// ---- aviso de reconexão
assert.equal(isReconnecting("reconnecting"), true); assert.equal(isReconnecting("signalReconnecting"), true);
for (const v of ["connected", "connecting", "disconnected", "", undefined, null, 5]) assert.equal(isReconnecting(v), false, String(v));
assert.equal(RECONNECT_NOTICE_DELAY_MS, 1200);
function fakeRoom(state = "connected") {
  const handlers = new Map();
  return { state, handlers, on: (e, f) => { handlers.set(e, [...(handlers.get(e) ?? []), f]); }, off: (e, f) => { handlers.set(e, (handlers.get(e) ?? []).filter((x) => x !== f)); },
    set(next) { this.state = next; (handlers.get("connectionStateChanged") ?? []).forEach((f) => f(next)); } };
}
function fakeTimers() {
  let now = 0, id = 0; const jobs = new Map();
  return { setTimeout: (fn, ms) => { jobs.set(++id, { at: now + ms, fn }); return id; }, clearTimeout: (i) => jobs.delete(i),
    advance(ms) { now += ms; for (const [i, j] of [...jobs]) if (j.at <= now) { jobs.delete(i); j.fn(); } }, get pending() { return jobs.size; } };
}
{
  const room = fakeRoom(); const t = fakeTimers(); const seen = [];
  const stop = watchReconnecting(room, "connectionStateChanged", (v) => seen.push(v), 1200, t);
  assert.deepEqual(seen, [], "conectado: nada a avisar");
  room.set("reconnecting"); t.advance(1000); assert.deepEqual(seen, [], "queda curta não pisca");
  t.advance(300); assert.deepEqual(seen, [true], "passou de 1,2 s: avisa");
  room.set("signalReconnecting"); t.advance(5000); assert.deepEqual(seen, [true], "trocar entre os dois estados de reconexão não repete");
  room.set("connected"); assert.deepEqual(seen, [true, false], "voltou: some");
  room.set("connected"); assert.deepEqual(seen, [true, false], "só avisa quando muda");
  // queda curta que volta antes do prazo: nunca aparece e não deixa relógio solto
  room.set("reconnecting"); t.advance(500); room.set("connected"); assert.equal(t.pending, 0, "o relógio é cancelado"); t.advance(5000); assert.deepEqual(seen, [true, false]);
  // cair de vez some o aviso
  room.set("reconnecting"); t.advance(1300); assert.deepEqual(seen, [true, false, true]); room.set("disconnected"); assert.deepEqual(seen, [true, false, true, false]);
  // dois avisos de reconexão seguidos não armam dois relógios
  room.set("reconnecting"); room.set("signalReconnecting"); assert.equal(t.pending, 1);
  stop(); assert.equal(t.pending, 0, "parar cancela o relógio"); assert.equal((room.handlers.get("connectionStateChanged") ?? []).length, 0, "e para de ouvir");
}
{ // já está reconectando quando o aviso começa a ser observado
  const room = fakeRoom("reconnecting"); const t = fakeTimers(); const seen = [];
  const stop = watchReconnecting(room, "connectionStateChanged", (v) => seen.push(v), 1200, t); t.advance(1200); assert.deepEqual(seen, [true]); stop();
}
{ // o prazo padrão vem das constantes (relógio de verdade)
  const room = fakeRoom(); const seen = []; const stop = watchReconnecting(room, "connectionStateChanged", (v) => seen.push(v));
  room.set("reconnecting"); await new Promise((r) => setTimeout(r, 50)); assert.deepEqual(seen, [], "ainda dentro do prazo"); room.set("connected"); stop();
}

// ---- ligações
const tile = await readFile(new URL("components/ParticipantTile.tsx", CLIENT), "utf8");
assert.ok(tile.includes("qualityView(useConnectionQuality(participant))"), "cada tile mostra a qualidade da própria pessoa");
assert.ok(tile.includes('quality.alert ? "flex" : "hidden group-hover/tile:flex group-focus-within/tile:flex"'), "ruim sempre à vista, boa só ao passar o mouse");
assert.ok(tile.includes("aria-label={quality.label}"), "leitor de tela");
const hook = await readFile(new URL("hooks/useConnectionQuality.ts", CLIENT), "utf8");
assert.ok(hook.includes("ParticipantEvent.ConnectionQualityChanged") && hook.includes("participant.off("), "ouve o aviso do LiveKit e para de ouvir");
const frame = await readFile(new URL("components/call/CallFrame.tsx", CLIENT), "utf8");
assert.ok(frame.includes("useCallWakeLock();"), "a chamada segura a tela");
assert.ok(frame.includes("<ReconnectNotice />"), "o aviso de reconexão está na chamada");
const notice = await readFile(new URL("components/call/ReconnectNotice.tsx", CLIENT), "utf8");
assert.ok(notice.includes("RoomEvent.ConnectionStateChanged") && notice.includes('role="status"'), "escuta o LiveKit e avisa o leitor de tela");
assert.ok(!(await readFile(new URL("lib/call/connection.ts", CLIENT), "utf8")).includes("livekit"), "connection.ts não puxa o LiveKit");
assert.ok(!(await readFile(new URL("lib/call/quality.ts", CLIENT), "utf8")).includes("livekit"), "quality.ts não puxa o LiveKit");
assert.ok(!(await readFile(new URL("lib/call/wakeLock.ts", CLIENT), "utf8")).includes("livekit"), "wakeLock.ts não puxa o LiveKit");
console.log("routes62 ok");
