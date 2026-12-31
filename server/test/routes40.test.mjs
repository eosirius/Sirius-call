// Tópico do chat do canal, limite de canais e chat da chamada ligado ao texto vinculado.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { tokenRouter } from "../.test-build/routes/token.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { setRooms } from "../.test-build/services/livekit.js";
import { accessFor, postMessage, typingTargets } from "../.test-build/chat/chat.js";
import { searchAll } from "../.test-build/search/search.js";
import { findChannelForMember } from "../.test-build/groups/groups.js";
import { channelAccessOf, isPrivateChannel, normalizeShape, viewerIds, visibleChannels, channelKindOf } from "../.test-build/groups/channelAccess.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e39-"));
const db = await initDatabase(dir);
const store = await openFileMessageStore(dir);
setMessageStore(store);
setRooms([]);
const mk = (n) => registerUser(db, n, "senha-bem-longa-1");
const [o, m1, m2, x] = [await mk("Olga"), await mk("Mara"), await mk("Milo"), await mk("Xico")];
const acct = (r, name) => ({ kind: "user", subjectId: r.id, displayName: name });
const [O, M1, M2, X] = [acct(o, "Olga"), acct(m1, "Mara"), acct(m2, "Milo"), acct(x, "Xico")];

const find = (router, m, p) => router.routes.find((r) => r.method === m && r.path === p);
async function call(router, m, p, req, skipSession = false) {
  let route = find(router, m, p); assert.ok(route, `${m} ${p} existe`);
  if (skipSession) route = { ...route, handlers: route.handlers.slice(1) };
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const G = (m, p, auth, extra = {}) => call(groupsRouter, m, p, { auth, body: {}, params: {}, query: {}, ...extra, headers: {}, ip: "1.1.1.1" });
const group = () => db.get().groups[0];

// ---- grupo com Olga (Comandante), Mara, Milo e Xico
let r = await G("POST", "/", O, { body: { name: "Nave" } });
assert.equal(r.statusCode, 201);
const gid = r.body.group.id;
r = await G("POST", "/:groupId/invites", O, { params: { groupId: gid }, body: {} });
const code = r.body.invite.code;
const { invitesRouter } = await import("../.test-build/routes/invites.js");
for (const who of [M1, M2, X]) assert.equal((await call(invitesRouter, "POST", "/join", { auth: who, body: { code }, params: {} }, true)).statusCode, 200);
const voiceId = group().channels[0].id;
const P = (extra = {}) => ({ groupId: gid, ...extra });
const create = (auth, body) => G("POST", "/:groupId/channels", auth, { params: P(), body });
const patch = (auth, channelId, body) => G("PATCH", "/:groupId/channels/:channelId", auth, { params: P({ channelId }), body });
const views = async (auth) => (await G("GET", "/", auth)).body.groups.find((g) => g.id === gid).channels;

import { GROUP_LIMITS, setChannelChatTopic, CHANNEL_TOPIC_MAX } from "../.test-build/groups/groups.js";

// ---- tópico do chat
let r2 = await create(O, { name: "avisos", type: "text" });
assert.equal(r2.statusCode, 201);
const txt = r2.body.channel.id;
assert.equal((await views(O)).find((c) => c.id === txt).chatTopic, null, "sem tópico no começo");
r = await patch(O, txt, { chatTopic: "  Regras   da\n casa  " });
assert.equal(r.statusCode, 200); assert.equal(r.body.channel.chatTopic, "Regras da casa", "espaços são normalizados");
assert.equal((await views(M1)).find((c) => c.id === txt).chatTopic, "Regras da casa", "todo mundo vê o tópico");
assert.equal((await patch(M1, txt, { chatTopic: "invasão" })).statusCode, 403, "membro comum não muda o tópico");
assert.equal((await views(M1)).find((c) => c.id === txt).chatTopic, "Regras da casa");
for (const bad of ["x".repeat(CHANNEL_TOPIC_MAX + 1), 5, {}, []]) assert.equal((await patch(O, txt, { chatTopic: bad })).statusCode, 400, `inválido: ${JSON.stringify(bad).slice(0, 20)}`);
assert.equal((await patch(O, txt, { chatTopic: "x".repeat(CHANNEL_TOPIC_MAX) })).statusCode, 200);
assert.equal((await patch(O, txt, { chatTopic: "   " })).statusCode, 200);
assert.equal((await views(O)).find((c) => c.id === txt).chatTopic, null, "texto em branco apaga");
r = await patch(O, txt, { chatTopic: "Boas-vindas", name: "avisos-gerais" });
assert.equal(r.statusCode, 200); assert.equal(r.body.channel.name, "avisos-gerais"); assert.equal(r.body.channel.chatTopic, "Boas-vindas", "nome e tópico juntos");
r = await patch(O, txt, { chatTopic: null });
assert.equal(r.statusCode, 200); assert.equal(r.body.channel.chatTopic, null);
assert.equal(group().channels.find((c) => c.id === txt).chatTopic, undefined, "null remove o campo");
// o canal de voz também aceita tópico; o de palco não (usa o tópico do palco)
assert.equal((await patch(O, voiceId, { chatTopic: "Sala principal" })).statusCode, 200);
const st = (await create(O, { name: "palco", type: "stage" })).body.channel.id;
assert.equal((await patch(O, st, { chatTopic: "x" })).statusCode, 400, "palco usa o tópico do palco");
// registro de moderação
assert.ok(group().audit.some((a) => a.action === "channel.rename" && a.detail.includes('tópico "Regras da casa"')), "mudança de tópico registrada");
assert.ok(group().audit.some((a) => a.action === "channel.rename" && a.detail.includes("tópico removido")), "remoção do tópico registrada");
// privado + tópico continuam protegidos: quem não vê o canal não consegue mexer nele
r = await create(O, { name: "cofre", type: "text", private: true });
const cofre = r.body.channel.id;
assert.equal((await patch(X, cofre, { chatTopic: "oi" })).statusCode, 403);
// sem mudar nada de verdade, o servidor não grava nem registra de novo
const trailBefore = group().audit.length;
assert.ok((await setChannelChatTopic(db, o.id, gid, txt, null)).ok);
assert.equal(group().audit.length, trailBefore, "sem mudança = sem registro");

// ---- limite de canais: 40, contando voz e texto
assert.equal(GROUP_LIMITS.channelsPerGroup, 40);
let made = 0;
while (group().channels.length < GROUP_LIMITS.channelsPerGroup) {
  const rr = await create(O, { name: `c${made}`, type: made % 2 ? "text" : undefined });
  if (rr.statusCode !== 201) break;
  made++;
}
assert.equal(group().channels.length, 40);
r = await create(O, { name: "a mais", type: "text" });
assert.equal(r.statusCode, 409, "passou do limite");

// ---- chat da chamada = texto vinculado (regra do client, em lib/channels.ts)
const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
const clientSrc2 = new URL("../../client/src/", import.meta.url);
const libSrc = await readFile(new URL("lib/channels.ts", clientSrc2), "utf8");
const js = ts.transpileModule(libSrc.replace(/^import .*$/gm, ""), { compilerOptions: { module: 99, target: 9 } }).outputText;
const lib = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const grp = { channels: [{ id: "v", type: undefined }, { id: "t1", type: "text", linkedChannelId: "v" }, { id: "t2", type: "text" }, { id: "w" }] };
assert.equal(lib.callChatChannelId(grp, "v"), "t1", "com texto vinculado, o chat da chamada é ele");
assert.equal(lib.callChatChannelId(grp, "w"), "w", "sem vínculo, o chat embutido da voz");
assert.equal(lib.callChatChannelId(null, "v"), "v");
assert.deepEqual(lib.callChatChannelIds(grp, "v"), ["v", "t1"]);
assert.deepEqual(lib.callChatChannelIds(grp, "w"), ["w"]);
// ligações na tela
const csrc = (f) => readFile(new URL(f, clientSrc2), "utf8");
const bar = await csrc("components/ControlBar.tsx");
assert.ok(bar.includes("callChatChannelId(callGroup, chatChannelId)") && bar.includes("openChat(chatTargetId)"), "o botão de chat do dock usa o texto vinculado");
const frame = await csrc("components/call/CallFrame.tsx");
assert.ok(frame.includes("callChatChannelIds("), "o chat vinculado fica ao lado da chamada");
const panel = await csrc("components/chat/ChatPanel.tsx");
assert.ok(panel.includes("chatTopic") && panel.includes("channelTopic"), "o cabeçalho do chat mostra o tópico");
const dlg = await csrc("components/groups/EditChannelDialog.tsx");
assert.ok(dlg.includes("chatTopic") && dlg.includes("edit-channel-topic"), "o editor tem o campo de tópico");

console.log("routes40 ok");
