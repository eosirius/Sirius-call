// "Chamar para a chamada" no app: lib/call/pings.ts, leitura do evento SSE e ligações na tela.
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
const pings = await load("lib/call/pings.ts");
const { parseCallPing, receiveCallPing, dismissCallPing, expireCallPings, clearCallPings, getCallPings, PING_TTL_MS, MAX_PINGS, JOIN_CHANNEL_EVENT } = pings;
globalThis.parseCallPing = parseCallPing; // o stream.ts importa isto
const { parseChatEvent } = await load("lib/chat/stream.ts");
const { inviteResultText } = await (async () => {
  const src = (await readFile(new URL("components/members/CallInviteButton.tsx", CLIENT), "utf8"));
  const fn = src.slice(src.indexOf("export function inviteResultText"), src.indexOf("interface CallInviteButtonProps"));
  const js = ts.transpileModule(fn, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
})();

const ok = { groupId: "g1", groupName: "Nave", channelId: "c1", channelName: "geral", fromId: "u1", fromName: "Mara", at: 5 };

// ---- parseCallPing
assert.deepEqual(parseCallPing(ok, 1000), { id: "c1:u1", groupId: "g1", groupName: "Nave", channelId: "c1", channelName: "geral", fromId: "u1", fromName: "Mara", at: 1000 }, "o relógio é do app, não do servidor");
for (const bad of [null, undefined, "x", 5, [], {}]) assert.equal(parseCallPing(bad), null, JSON.stringify(bad));
for (const key of Object.keys(ok).filter((k) => k !== "at")) {
  assert.equal(parseCallPing({ ...ok, [key]: undefined }), null, `sem ${key}`);
  assert.equal(parseCallPing({ ...ok, [key]: "  " }), null, `${key} vazio`);
  assert.equal(parseCallPing({ ...ok, [key]: 7 }), null, `${key} não-texto`);
}
assert.equal(parseCallPing({ ...ok, fromName: "x".repeat(500) }).fromName.length, 64, "nome gigante é cortado");
assert.equal(parseCallPing({ ...ok, extra: "<img src=x onerror=1>" }).extra, undefined, "campo de fora não passa");

// ---- fila
clearCallPings();
const mk = (from, channel = "c1", at = 1000) => parseCallPing({ ...ok, fromId: from, fromName: from, channelId: channel }, at);
receiveCallPing(mk("a")); receiveCallPing(mk("b"));
assert.deepEqual(getCallPings().map((p) => p.fromId), ["a", "b"]);
receiveCallPing(mk("a", "c1", 2000)); // mesma pessoa e canal: só atualiza e vai para o fim
assert.deepEqual(getCallPings().map((p) => p.fromId), ["b", "a"]); assert.equal(getCallPings()[1].at, 2000);
receiveCallPing(mk("a", "c2")); // outro canal = outro convite
assert.equal(getCallPings().length, 3);
receiveCallPing(mk("d")); // passou do teto: o mais antigo sai
assert.equal(getCallPings().length, MAX_PINGS); assert.equal(MAX_PINGS, 3);
assert.ok(!getCallPings().some((p) => p.id === "c1:b"), "o mais antigo saiu");
dismissCallPing("c1:a"); assert.ok(!getCallPings().some((p) => p.id === "c1:a"));
const before = getCallPings(); dismissCallPing("nao-existe"); assert.equal(getCallPings(), before, "dispensar o que não existe não muda nada");
clearCallPings(); assert.equal(getCallPings().length, 0);

// ---- validade
receiveCallPing(mk("a", "c1", 1000)); receiveCallPing(mk("b", "c1", 20000));
assert.equal(PING_TTL_MS, 45_000);
assert.equal(expireCallPings(1000 + PING_TTL_MS - 1), false, "ainda vale");
assert.equal(getCallPings().length, 2);
assert.equal(expireCallPings(1000 + PING_TTL_MS), true, "venceu no segundo exato");
assert.deepEqual(getCallPings().map((p) => p.fromId), ["b"]);
assert.equal(expireCallPings(20000 + PING_TTL_MS + 1), true); assert.equal(getCallPings().length, 0);
assert.equal(expireCallPings(), false);

// ---- evento do servidor
const ev = (obj) => parseChatEvent({ event: "call-ping", data: JSON.stringify(obj) });
const parsed = ev(ok); assert.equal(parsed.type, "call-ping"); assert.equal(parsed.ping.fromName, "Mara"); assert.equal(parsed.ping.id, "c1:u1");
assert.equal(ev({ ...ok, fromId: 5 }), null, "evento torto é ignorado");
assert.equal(parseChatEvent({ event: "call-ping", data: "{" }), null, "JSON quebrado é ignorado");

// ---- texto do resultado
assert.equal(inviteResultText("Mara", "live"), "Mara foi chamada.");
assert.match(inviteResultText("Mara", "push"), /app fechado/);
assert.match(inviteResultText("Mara", "none"), /Não deu para avisar Mara/);

// ---- ligações na tela
const src = (f) => readFile(new URL(f, CLIENT), "utf8");
const provider = await src("components/ChatProvider.tsx");
assert.ok(provider.includes("onCallPing: (ping) => {") && provider.includes("receiveCallPing(ping);") && provider.includes('playSound("notify")'), "o convite entra na fila e toca o som de aviso (que respeita Não perturbar)");
assert.ok(provider.includes("clearCallPings();"), "sair da conta limpa os convites");
assert.ok(provider.includes("<CallPingAlerts />"));
const frame = await src("components/shell/AppFrame.tsx");
assert.ok(frame.includes("JOIN_CHANNEL_EVENT") && frame.includes("onJoinChannel(channel)") && frame.includes("channel.room === props.currentRoom"), "Entrar leva ao canal, menos se já estou nele");
assert.ok(frame.includes("callChannel={callChannel}"));
const side = await src("components/members/MemberSidebar.tsx");
assert.ok(side.includes("callChannel && isAccount && m.id !== selfId && !inMyCall.has(m.id)"), "só chama conta, nunca a si mesmo nem quem já está na chamada");
assert.equal(JOIN_CHANNEL_EVENT, "sirius:join-channel");
console.log("routes58 ok");
