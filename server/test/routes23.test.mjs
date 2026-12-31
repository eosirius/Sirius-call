import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { chatRouter } from "../.test-build/routes/chat.js";
import { searchRouter } from "../.test-build/routes/search.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { editMessage, postMessage, postSticker, readMessages } from "../.test-build/chat/chat.js";
import { listThreads, readThread, updateThread, createThread } from "../.test-build/chat/threads.js";
import { summarizeThread, threadTitle, renamedTitle, THREAD_LIMITS } from "../.test-build/chat/threadState.js";
import { getChatHub } from "../.test-build/chat/hub.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { sendRequest, acceptRequest } from "../.test-build/friends/friends.js";
import { dmChannelId } from "../.test-build/friends/dm.js";

// ---------- regras puras ----------
assert.equal(threadTitle("  Título   com\n quebra ", "x"), "Título com quebra");
assert.equal(threadTitle("", "Corpo da mensagem"), "Corpo da mensagem");
assert.equal(threadTitle(undefined, ""), "Tópico");
assert.equal(threadTitle("a".repeat(100), "").length, THREAD_LIMITS.titleMax);
assert.ok(threadTitle("a".repeat(100), "").endsWith("…"));
assert.equal(renamedTitle("   "), null); assert.equal(renamedTitle(5), null); assert.equal(renamedTitle(" ok "), "ok");
const meta = { title: "t", createdBy: "u", createdAt: 1000, lastAt: 1000, replies: 2, archivedAt: null };
assert.equal(summarizeThread(meta, 1000 + THREAD_LIMITS.autoArchiveMs - 1).archived, false);
assert.equal(summarizeThread(meta, 1000 + THREAD_LIMITS.autoArchiveMs).archived, true, "24 h sem resposta arquiva");
assert.equal(summarizeThread(meta, 5000).archiveAt, 1000 + THREAD_LIMITS.autoArchiveMs);
const manual = summarizeThread({ ...meta, archivedAt: 3 }, 5000); assert.equal(manual.archived, true); assert.equal(manual.archiveAt, null);

// ---------- cenário ----------
const dir = await mkdtemp(path.join(os.tmpdir(), "e23-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
for (const n of ["Olga", "Ana", "Beto", "Xavier"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A, B, X] = [au(U.Olga), au(U.Ana), au(U.Beto), au(U.Xavier)];
const g = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g.channels[0].id;
await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); for (const u of [U.Ana, U.Beto]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; } });
const g2 = (await createGroup(db, U.Xavier.id, "Base")).value; const ch2 = g2.channels[0].id;

// Os limitadores de ritmo contam pelo relógio: cada chamada "passa" 11 s (assim os testes não esbarram neles).
const realNow = Date.now.bind(Date); let skew = 0; Date.now = () => realNow() + skew;
async function call(router, m, p, req) {
  skew += 11_000;
  const route = router.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (v) => ((res.body = v), resolve(res), res); res.end = res.json;
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const C = (m, p, auth, params = {}, body = {}, query = {}) => call(chatRouter, m, p, { auth, params, body, query, headers: {}, header: () => "" });
const send = (auth, channelId, body) => C("POST", "/:channelId/messages", auth, { channelId }, body);

// captura dos eventos em tempo real (Olga está com o app aberto)
const events = [];
getChatHub().add({ subjectId: U.Olga.id, res: { write: (t) => events.push(t), end() {} } });
const evs = (name) => events.filter((e) => e.startsWith(`event: ${name}\n`)).map((e) => JSON.parse(e.split("data: ")[1]));

// ---------- abrir um tópico ----------
let r = await send(A, ch, { body: "Alguém tem ideia para o fim de semana? Pensei em acampar no sítio do tio" });
const m1 = r.body.message.id; assert.equal(r.body.message.thread, null); assert.equal(r.body.message.threadId, null);
r = await C("POST", "/:channelId/messages/:id/thread", A, { channelId: ch, id: String(m1) }, {});
assert.equal(r.statusCode, 201, JSON.stringify(r.body));
let th = r.body.thread;
assert.equal(th.id, m1); assert.equal(th.channelId, ch); assert.equal(th.title, "Alguém tem ideia para o fim de semana? Pensei em acampar no sítio do tio".slice(0, 59) .trimEnd() + "…", "título padrão = começo da mensagem");
assert.equal(th.replies, 0); assert.equal(th.archived, false); assert.equal(th.createdByName, "Ana"); assert.equal(th.parent.id, m1);
assert.ok(th.archiveAt > Date.now());
assert.equal(evs("updated").at(-1).message.thread.title, th.title, "a origem com o resumo vai ao vivo");
assert.ok(!("createdBy" in evs("updated").at(-1).message.thread), "o resumo não vaza o resto do registro");
r = await C("POST", "/:channelId/messages/:id/thread", B, { channelId: ch, id: String(m1) }, {}); assert.equal(r.statusCode, 409, "só um tópico por mensagem");
r = await C("POST", "/:channelId/messages/:id/thread", B, { channelId: ch, id: "999" }, {}); assert.equal(r.statusCode, 404);
r = await C("POST", "/:channelId/messages/:id/thread", B, { channelId: ch, id: "abc" }, {}); assert.equal(r.statusCode, 404);
r = await C("POST", "/:channelId/messages/:id/thread", X, { channelId: ch, id: String(m1) }, {}); assert.equal(r.statusCode, 404, "quem não é da constelação não vê o canal");
r = await send(B, ch, { body: "Segunda mensagem" }); const m2 = r.body.message.id;
r = await C("POST", "/:channelId/messages/:id/thread", B, { channelId: ch, id: String(m2) }, { title: "  Comida  do\nacampamento " });
assert.equal(r.statusCode, 201); assert.equal(r.body.thread.title, "Comida do acampamento");

// ---------- responder no tópico ----------
r = await send(B, ch, { body: "Eu topo! Levo a barraca", threadId: m1 });
assert.equal(r.statusCode, 201, JSON.stringify(r.body)); const t1 = r.body.message.id; assert.equal(r.body.message.threadId, m1);
r = await send(O, ch, { body: "Eu levo o violão", threadId: m1, replyTo: t1 }); assert.equal(r.statusCode, 201); const t2 = r.body.message.id;
assert.equal(r.body.message.replyTo.id, t1, "responder dentro do tópico vale");
r = await send(A, ch, { sticker: "s:rigel-serio", threadId: m1 }); assert.equal(r.statusCode, 201, JSON.stringify(r.body)); const t3 = r.body.message.id;
assert.equal(evs("updated").at(-1).message.thread.replies, 3, "cada resposta manda a origem com a contagem nova");
assert.equal(evs("message").at(-1).message.threadId, m1);

// fora da lista principal; dentro do tópico
r = await C("GET", "/:channelId/messages", O, { channelId: ch });
assert.deepEqual(r.body.messages.map((m) => m.id), [m1, m2], "respostas de tópico não aparecem no canal");
assert.equal(r.body.messages[0].thread.replies, 3); assert.equal(r.body.messages[0].thread.title.startsWith("Alguém"), true);
r = await C("GET", "/:channelId/threads/:id/messages", B, { channelId: ch, id: String(m1) });
assert.equal(r.statusCode, 200); assert.deepEqual(r.body.messages.map((m) => m.id), [t1, t2, t3]); assert.equal(r.body.hasMore, false);
assert.equal(r.body.thread.replies, 3); assert.equal(r.body.thread.parent.id, m1);
r = await C("GET", "/:channelId/threads/:id/messages", B, { channelId: ch, id: String(m1) }, {}, { after: String(t1) }); assert.deepEqual(r.body.messages.map((m) => m.id), [t2, t3], "after recupera o que passou");
r = await C("GET", "/:channelId/threads/:id/messages", B, { channelId: ch, id: String(m1) }, {}, { before: String(t3), limit: "1" }); assert.deepEqual(r.body.messages.map((m) => m.id), [t2]); assert.equal(r.body.hasMore, true);
r = await C("GET", "/:channelId/threads/:id/messages", X, { channelId: ch, id: String(m1) }); assert.equal(r.statusCode, 404, "de fora não lê");
r = await C("GET", "/:channelId/threads/:id/messages", B, { channelId: ch, id: String(m2 + 100) }); assert.equal(r.statusCode, 404);
r = await C("GET", "/:channelId/threads/:id/messages", B, { channelId: ch, id: String(t1) }); assert.equal(r.statusCode, 404, "resposta não é origem de tópico");

// regras de resposta e de id
r = await send(B, ch, { body: "x", threadId: m2 + 50 }); assert.equal(r.statusCode, 404, "tópico que não existe");
r = await send(B, ch, { body: "x", threadId: "abc" }); assert.equal(r.statusCode, 404);
r = await send(B, ch, { body: "x", threadId: t1 }); assert.equal(r.statusCode, 404, "não dá para abrir tópico dentro de tópico");
r = await send(B, ch, { body: "x", threadId: 1.5 }); assert.equal(r.statusCode, 404);
const m3 = (await send(A, ch, { body: "sem tópico" })).body.message.id;
r = await send(B, ch, { body: "x", threadId: m3 }); assert.equal(r.statusCode, 404, "mensagem sem tópico");
r = await send(B, ch, { body: "x", threadId: m1, replyTo: m2 }); assert.equal(r.statusCode, 400, "dentro do tópico não responde mensagem do canal");
r = await send(B, ch, { body: "x", replyTo: t1 }); assert.equal(r.statusCode, 400, "no canal não responde mensagem de tópico");
r = await send(B, ch, { body: "ok", threadId: m1, replyTo: m1 }); assert.equal(r.statusCode, 201, "pode responder à própria origem"); const t4 = r.body.message.id;
r = await send(X, ch, { body: "x", threadId: m1 }); assert.equal(r.statusCode, 404);
r = await send(X, ch2, { body: "x", threadId: m1 }); assert.equal(r.statusCode, 404, "tópico de outro canal");

// reagir a uma resposta: o aviso diz de qual tópico é
r = await C("PUT", "/:channelId/messages/:id/reactions/:emoji", O, { channelId: ch, id: String(t1), emoji: "👍" });
assert.equal(r.statusCode, 200, JSON.stringify(r.body)); assert.equal(evs("reaction").at(-1).threadId, m1); assert.equal(evs("reaction").at(-1).id, t1);
r = await C("PUT", "/:channelId/messages/:id/reactions/:emoji", O, { channelId: ch, id: String(m2), emoji: "👍" });
assert.equal(evs("reaction").at(-1).threadId, null, "mensagem do canal: sem tópico");

// editar, reagir e fixar
let e = await editMessage(db, ms, U.Beto.id, ch, t1, "Eu topo! Levo a barraca e a lanterna"); assert.equal(e.ok, true); assert.equal(e.value.message.threadId, m1);
r = await C("PUT", "/:channelId/messages/:id/pin", O, { channelId: ch, id: String(t1) }); assert.equal(r.statusCode, 400, "resposta de tópico não se fixa");
r = await C("PUT", "/:channelId/messages/:id/pin", O, { channelId: ch, id: String(m1) }); assert.equal(r.statusCode, 200, "a origem se fixa normalmente");

// ---------- conversa direta não tem tópico ----------
await sendRequest(db, U.Ana.id, U.Beto.id, Date.now()); await acceptRequest(db, U.Beto.id, U.Ana.id);
const dm = dmChannelId(U.Ana.id, U.Beto.id);
const dmMsg = (await send(A, dm, { body: "oi" })).body.message.id;
r = await C("POST", "/:channelId/messages/:id/thread", A, { channelId: dm, id: String(dmMsg) }, {}); assert.equal(r.statusCode, 400);
r = await send(A, dm, { body: "x", threadId: dmMsg }); assert.equal(r.statusCode, 400);
r = await C("GET", "/:channelId/threads", A, { channelId: dm }); assert.equal(r.statusCode, 400);

// ---------- lista de tópicos ----------
r = await C("GET", "/:channelId/threads", B, { channelId: ch });
assert.deepEqual(r.body.threads.map((t) => t.id), [m1, m2], "o que teve resposta mais recente primeiro");
r = await C("GET", "/:channelId/threads", B, { channelId: ch }, {}, { state: "archived" }); assert.equal(r.body.threads.length, 0);
r = await C("GET", "/:channelId/threads", X, { channelId: ch }); assert.equal(r.statusCode, 404);

// ---------- arquivar, reabrir, renomear ----------
r = await C("PATCH", "/:channelId/threads/:id", B, { channelId: ch, id: String(m1) }, { archived: true }); assert.equal(r.statusCode, 403, "Beto não abriu o tópico nem modera");
r = await C("PATCH", "/:channelId/threads/:id", B, { channelId: ch, id: String(m1) }, { title: "x" }); assert.equal(r.statusCode, 403);
r = await C("PATCH", "/:channelId/threads/:id", A, { channelId: ch, id: String(m1) }, { archived: true }); assert.equal(r.statusCode, 200, "quem abriu arquiva"); assert.equal(r.body.thread.archived, true); assert.equal(r.body.thread.archiveAt, null);
assert.equal(evs("updated").at(-1).message.thread.archived, true);
const before = events.length;
r = await C("PATCH", "/:channelId/threads/:id", A, { channelId: ch, id: String(m1) }, { archived: true }); assert.equal(r.statusCode, 200); assert.equal(events.length, before, "repetir não avisa ninguém");
r = await send(B, ch, { body: "x", threadId: m1 }); assert.equal(r.statusCode, 409, "arquivado é só leitura");
r = await send(B, ch, { sticker: "s:rigel-serio", threadId: m1 }); assert.equal(r.statusCode, 409);
r = await C("GET", "/:channelId/threads/:id/messages", B, { channelId: ch, id: String(m1) }); assert.equal(r.statusCode, 200, "mas dá para ler");
r = await C("GET", "/:channelId/threads", B, { channelId: ch }, {}, { state: "archived" }); assert.deepEqual(r.body.threads.map((t) => t.id), [m1]);
r = await C("GET", "/:channelId/threads", B, { channelId: ch }, {}, { state: "active" }); assert.deepEqual(r.body.threads.map((t) => t.id), [m2]);
r = await C("PATCH", "/:channelId/threads/:id", O, { channelId: ch, id: String(m1) }, { archived: false, title: "Acampamento!" });
assert.equal(r.statusCode, 200, "o Comandante reabre"); assert.equal(r.body.thread.archived, false); assert.equal(r.body.thread.title, "Acampamento!");
r = await send(B, ch, { body: "voltamos", threadId: m1 }); assert.equal(r.statusCode, 201);
r = await C("PATCH", "/:channelId/threads/:id", O, { channelId: ch, id: String(m1) }, { title: "   " }); assert.equal(r.statusCode, 400);
r = await C("PATCH", "/:channelId/threads/:id", O, { channelId: ch, id: String(m1 + 777) }, { archived: true }); assert.equal(r.statusCode, 404);
r = await C("PATCH", "/:channelId/threads/:id", X, { channelId: ch, id: String(m1) }, { archived: true }); assert.equal(r.statusCode, 404);

// ---------- arquivamento por tempo (24 h) ----------
const later = Date.now() + THREAD_LIMITS.autoArchiveMs + 60_000;
let lt = await listThreads(db, ms, U.Beto.id, ch, "active", later); assert.deepEqual(lt.value.map((t) => t.id), [], "sem resposta por 24 h arquiva sozinho");
assert.equal((await listThreads(db, ms, U.Beto.id, ch, "archived", later)).value.length, 2);
let late = await postMessage(db, ms, B, ch, "tarde demais", undefined, m1, later); assert.deepEqual([late.ok, late.error], [false, "thread-archived"]);
const reopened = await updateThread(db, ms, U.Olga.id, ch, m1, { archived: false }, later); assert.equal(reopened.value.thread.archived, false, "reabrir recomeça as 24 h");
late = await postMessage(db, ms, B, ch, "agora vai", undefined, m1, later + 1000); assert.equal(late.ok, true);
assert.equal((await readThread(db, ms, U.Beto.id, ch, m1, {}, later + 2000)).value.thread.replies >= 5, true);

// ---------- apagar resposta / origem ----------
const repliesBefore = (await readThread(db, ms, U.Beto.id, ch, m1, {})).value.thread.replies;
r = await C("DELETE", "/:channelId/messages/:id", A, { channelId: ch, id: String(t3) }, {});
assert.equal(r.statusCode, 200);
assert.deepEqual(evs("removed").at(-1), { channelId: ch, id: t3, threadId: m1 }, "o aviso diz de qual tópico saiu");
assert.equal(evs("updated").at(-1).message.thread.replies, repliesBefore - 1, "e a contagem da origem desce");
r = await C("DELETE", "/:channelId/messages/:id", B, { channelId: ch, id: String(m1) }, {}); assert.equal(r.statusCode, 403, "Beto não apaga a origem da Ana");
r = await C("DELETE", "/:channelId/messages/:id", A, { channelId: ch, id: String(m1) }, {}); assert.equal(r.statusCode, 200);
assert.equal(await ms.get(ch, t1), null, "apagar a origem apaga as respostas");
assert.equal(await ms.get(ch, t4), null);
assert.equal((await ms.threads(ch)).length, 1, "sobrou só o tópico da outra mensagem");
r = await C("GET", "/:channelId/threads/:id/messages", B, { channelId: ch, id: String(m1) }); assert.equal(r.statusCode, 404);
r = await send(B, ch, { body: "x", threadId: m1 }); assert.equal(r.statusCode, 404);

// ---------- busca ----------
const m5 = (await send(A, ch, { body: "Quem vai ao mercado?" })).body.message.id;
r = await C("POST", "/:channelId/messages/:id/thread", A, { channelId: ch, id: String(m5) }, { title: "Lista de Compras" }); assert.equal(r.statusCode, 201);
await send(B, ch, { body: "Preciso de tomate fresquinho", threadId: m5 });
const S = (auth, q, extra = {}) => call(searchRouter, "GET", "/", { auth, query: { q, ...extra }, header: () => "" });
r = await S(O, "tomate");
assert.equal(r.body.messages.length, 1); assert.equal(r.body.messages[0].threadId, m5); assert.equal(r.body.messages[0].threadTitle, "Lista de Compras");
r = await S(O, "compras");
assert.deepEqual(r.body.threads.map((t) => [t.id, t.title, t.channelId, t.groupName, t.replies, t.archived]), [[m5, "Lista de Compras", ch, "Nave", 1, false]]);
r = await S(O, "comida"); assert.equal(r.body.threads.length, 1, "título do outro tópico (sem acento/maiúscula)"); assert.equal(r.body.threads[0].title, "Comida do acampamento");
r = await S(X, "compras"); assert.equal(r.body.threads.length, 0, "tópico de outra constelação não aparece");
r = await S(X, "tomate"); assert.equal(r.body.messages.length, 0);
r = await S(O, "compras", { groupId: g.id }); assert.equal(r.body.threads.length, 1);
r = await S(O, "compras", { groupId: g2.id }); assert.equal(r.body.threads.length, 0);
r = await S(O, "a"); assert.deepEqual(r.body.threads, []);

// ---------- leitura direta pelo servidor ----------
const page = await readMessages(db, ms, U.Olga.id, ch, {}); assert.ok(page.value.messages.every((m) => !m.threadId), "o canal nunca mistura respostas de tópico");
const outsider = await createThread(db, ms, U.Xavier.id, ch, m5, "x"); assert.equal(outsider.ok, false);
const again = await createThread(db, ms, U.Ana.id, ch, m5, "x"); assert.deepEqual([again.ok, again.error], [false, "thread-exists"]);
const stk = await postSticker(db, ms, A, ch, "s:rigel-serio", undefined, m5); assert.equal(stk.ok, true);

console.log("routes23 ok");
