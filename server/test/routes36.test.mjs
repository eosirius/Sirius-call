import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore, getMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, readMessages, removeMessage, editMessage } from "../.test-build/chat/chat.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { parseEventCommand, EVENT_LIMITS, getEvent, removeEventsOfChannels, statusOf, eventView } from "../.test-build/chat/events.js";
import { answerEvent, cancelEvent, readEvent, listUpcomingEvents } from "../.test-build/chat/eventActions.js";
import { runEventNotices, sendEventNotices, EVENT_NOTICE } from "../.test-build/chat/eventSweeper.js";
import { applySlashCommand, isEventsListCommand, COMMANDS } from "../.test-build/chat/commands.js";
import { setMemberTimeout } from "../.test-build/groups/moderation.js";
import { setAutomodRule, resetAutomodMemory } from "../.test-build/groups/automod.js";
import { chatRouter } from "../.test-build/routes/chat.js";
import { getChatHub } from "../.test-build/chat/hub.js";

// ================= comando (relógio fixo: quinta, 31/12/2026, 12:00 em Brasília) =================
const brt = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h + 3, mi);
const NOW = brt(2026, 12, 31, 12, 0);
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const pe = (t, now = NOW) => parseEventCommand(t, now);
let x = pe("sexta 20h Noite de jogos | traga o controle");
assert.ok(x.ok, JSON.stringify(x)); assert.equal(x.event.startsAt, brt(2027, 1, 1, 20, 0), "sexta 20h"); assert.equal(x.event.title, "Noite de jogos"); assert.equal(x.event.description, "traga o controle");
x = pe("25/12/2027 20:00 Natal"); assert.ok(x.ok); assert.equal(x.event.description, "");
x = pe("amanhã 9h  Reunião   com   espaços  |  desc  longa "); assert.ok(x.ok); assert.equal(x.event.title, "Reunião com espaços"); assert.equal(x.event.description, "desc longa");
assert.equal(pe("").ok, false); assert.match(pe("").message, /Como usar/);
assert.equal(pe("sexta 20h").ok, false); assert.match(pe("sexta 20h").message, /nome do evento/);
assert.equal(pe("sexta 20h | só descrição").ok, false, "sem título");
assert.equal(pe("nunca Festa").ok, false, "quando inválido");
assert.equal(pe("30s Festa").ok, false); assert.match(pe("30s Festa").message, /pelo menos 1 minuto/);
assert.ok(pe("2min Festa").ok, "2 min já vale");
assert.equal(pe(`1h ${"a".repeat(EVENT_LIMITS.title + 1)}`).ok, false); assert.ok(pe(`1h ${"a".repeat(EVENT_LIMITS.title)}`).ok);
assert.equal(pe(`1h T | ${"d".repeat(EVENT_LIMITS.description + 1)}`).ok, false); assert.ok(pe(`1h T | ${"d".repeat(EVENT_LIMITS.description)}`).ok);
x = pe("1h Festa \u0000 com \n controle"); assert.ok(x.ok); assert.equal(x.event.title, "Festa com controle", "caracteres de controle viram espaço");
// comandos
assert.equal(applySlashCommand("/evento 1h Festa", undefined, NOW).kind, "event");
assert.equal(applySlashCommand("/evento", undefined, NOW).kind, "error");
assert.equal(applySlashCommand("/EVENTO 1h Festa", undefined, NOW).kind, "event");
assert.equal(applySlashCommand("//evento 1h Festa", undefined, NOW).kind, "replace", "// escapa");
assert.equal(applySlashCommand("/eventos", undefined, NOW).kind, "error", "a lista é atendida pela rota");
assert.equal(isEventsListCommand("/eventos"), true); assert.equal(isEventsListCommand("  /EVENTOS  "), true); assert.equal(isEventsListCommand("/eventos x"), false); assert.equal(isEventsListCommand("//eventos"), false); assert.equal(isEventsListCommand("/evento"), false);
assert.ok(COMMANDS.some((c) => c.name === "evento") && COMMANDS.some((c) => c.name === "eventos"));

// ================= no chat =================
const dir = await mkdtemp(path.join(os.tmpdir(), "e36-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
for (const n of ["Olga", "Ana", "Bia", "Dora", "Eli"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A, B, D] = [au(U.Olga), au(U.Ana), au(U.Bia), au(U.Dora)];
const g = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g.channels[0].id;
const OLD = Date.now() - 10 * DAY;
await db.update((d) => {
  const gr = d.groups.find((q) => q.id === g.id);
  for (const u of [U.Ana, U.Bia, U.Eli]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; }
  for (const u of d.users) u.createdAt = OLD;
});
const T = Date.now();
const store = () => getMessageStore();
const post = (a, text, now = T) => postMessage(db, store(), a, ch, text, undefined, undefined, now);
const msgs = async (viewer = A) => (await readMessages(db, store(), viewer.subjectId, ch, {})).value.messages;
const inTwoDays = "2d";

// criar
let r = await post(A, `/evento ${inTwoDays} Noite de jogos | traga o controle`);
assert.ok(r.ok, JSON.stringify(r)); const m1 = r.value.message;
assert.equal(m1.body, "📅 Noite de jogos"); assert.ok(m1.event, "a mensagem leva o evento"); assert.equal(m1.event.title, "Noite de jogos"); assert.equal(m1.event.description, "traga o controle");
assert.equal(m1.event.startsAt, T + 2 * DAY); assert.equal(m1.event.status, "upcoming"); assert.equal(m1.event.createdBy, U.Ana.id); assert.equal(m1.event.createdByName, "Ana");
assert.deepEqual(m1.event.counts, { yes: 1, maybe: 0, no: 0 }, "quem cria já vai"); assert.deepEqual(m1.event.people.yes.map((q) => q.id), [U.Ana.id]);
assert.ok(getEvent(db, ch, m1.id), "gravado em Database.events");
assert.ok((await msgs(B)).find((q) => q.id === m1.id).event, "quem lê o canal vê o evento");
assert.equal((await post(A, "oi")).value.message.event, null, "mensagem comum não tem evento");
assert.equal((await post(A, "/evento ruim")).ok, false); assert.equal((await post(A, "/evento ruim")).error, "bad-command");
// só em canal de constelação
r = await postMessage(db, store(), A, `dm:${[U.Ana.id, U.Bia.id].sort().join(":")}`, "/evento 1h x", undefined, undefined, T); assert.equal(r.ok, false);
// responder
let a = await answerEvent(db, U.Bia.id, ch, m1.id, "yes"); assert.ok(a.ok, JSON.stringify(a)); assert.deepEqual(a.value.event.counts, { yes: 2, maybe: 0, no: 0 });
assert.deepEqual(a.value.recipients.sort(), [...db.get().groups.find((q) => q.id === g.id).memberIds].sort(), "o aviso ao vivo vai para a constelação");
a = await answerEvent(db, U.Bia.id, ch, m1.id, "maybe"); assert.deepEqual(a.value.event.counts, { yes: 1, maybe: 1, no: 0 }, "mudar de resposta troca, não soma");
a = await answerEvent(db, U.Bia.id, ch, m1.id, "maybe"); assert.deepEqual(a.value.event.counts, { yes: 1, maybe: 1, no: 0 }, "repetir é idempotente");
a = await answerEvent(db, U.Eli.id, ch, m1.id, "no"); assert.deepEqual(a.value.event.counts, { yes: 1, maybe: 1, no: 1 }); assert.deepEqual(a.value.event.people.no.map((q) => q.name), ["Eli"]);
a = await answerEvent(db, U.Bia.id, ch, m1.id, null); assert.deepEqual(a.value.event.counts, { yes: 1, maybe: 0, no: 1 }, "null tira a resposta");
assert.equal((await answerEvent(db, U.Bia.id, ch, m1.id, "talvez")).error, "bad-option", "resposta inválida");
assert.equal((await answerEvent(db, U.Bia.id, ch, m1.id, undefined)).error, "bad-option");
assert.equal((await answerEvent(db, U.Bia.id, ch, m1.id, { $set: 1 })).error, "bad-option");
assert.equal((await answerEvent(db, U.Dora.id, ch, m1.id, "yes")).error, "not-found", "quem não é da constelação");
assert.equal((await answerEvent(db, U.Bia.id, ch, 99999, "yes")).error, "not-found");
// respostas simultâneas não se perdem
await Promise.all([U.Bia, U.Eli].map((u) => answerEvent(db, u.id, ch, m1.id, "yes")));
assert.deepEqual(getEvent(db, ch, m1.id).rsvps, { [U.Ana.id]: "yes", [U.Bia.id]: "yes", [U.Eli.id]: "yes" });
// timeout barra
assert.ok((await setMemberTimeout(db, U.Olga.id, g.id, U.Eli.id, 5 * MIN, null, Date.now())).ok);
assert.equal((await answerEvent(db, U.Eli.id, ch, m1.id, "no")).error, "timeout");
await db.update((d) => { delete d.groups.find((q) => q.id === g.id).timeouts; });
// sem a permissão de reagir não responde
await db.update((d) => { d.groups.find((q) => q.id === g.id).everyonePermissions = ["chat.send", "call.connect", "call.speak", "call.video", "stage.request"]; });
assert.equal((await answerEvent(db, U.Bia.id, ch, m1.id, "no")).error, "no-permission", "sem chat.react");
await db.update((d) => { delete d.groups.find((q) => q.id === g.id).everyonePermissions; });
assert.ok((await answerEvent(db, U.Bia.id, ch, m1.id, "no")).ok);
// ler
assert.equal(readEvent(db, U.Bia.id, ch, m1.id).value.event.counts.no, 1); assert.equal(readEvent(db, U.Dora.id, ch, m1.id).error, "not-found");

// status pelo relógio
const rec = getEvent(db, ch, m1.id);
assert.equal(statusOf(rec, rec.startsAt - 1), "upcoming"); assert.equal(statusOf(rec, rec.startsAt), "live"); assert.equal(statusOf(rec, rec.startsAt + EVENT_LIMITS.liveForMs - 1), "live"); assert.equal(statusOf(rec, rec.startsAt + EVENT_LIMITS.liveForMs), "ended");
assert.equal((await answerEvent(db, U.Bia.id, ch, m1.id, "yes", rec.startsAt + EVENT_LIMITS.liveForMs)).error, "event-closed", "encerrado não aceita resposta");
assert.ok((await answerEvent(db, U.Bia.id, ch, m1.id, "yes", rec.startsAt + HOUR)).ok, "durante o evento ainda aceita");

// cancelar
assert.equal((await cancelEvent(db, U.Bia.id, ch, m1.id)).error, "forbidden", "Tripulante não cancela o dos outros");
assert.equal((await cancelEvent(db, U.Dora.id, ch, m1.id)).error, "not-found", "de fora");
await db.update((d) => { d.groups.find((q) => q.id === g.id).moderatorIds = [U.Bia.id]; });
r = await post(O, `/evento ${inTwoDays} Do Comandante`); const mO = r.value.message;
assert.equal((await cancelEvent(db, U.Bia.id, ch, mO.id)).error, "forbidden", "Oficial não cancela o do Comandante");
r = await post(A, `/evento ${inTwoDays} Do Tripulante`); const mA = r.value.message;
let c = await cancelEvent(db, U.Bia.id, ch, mA.id); assert.ok(c.ok, "Oficial cancela o de um Tripulante"); assert.equal(c.value.event.status, "cancelled"); assert.equal(c.value.changed, true);
assert.deepEqual(c.value.notify, [U.Ana.id], "avisa quem ia (menos quem cancelou)");
await db.update((d) => { d.groups.find((q) => q.id === g.id).moderatorIds = []; });
c = await cancelEvent(db, U.Ana.id, ch, mO.id); assert.equal(c.error, "forbidden");
c = await cancelEvent(db, U.Olga.id, ch, mA.id); assert.ok(c.ok); assert.equal(c.value.changed, false, "cancelar de novo não muda nada");
assert.equal((await answerEvent(db, U.Bia.id, ch, mA.id, "yes")).error, "event-closed", "cancelado não aceita resposta");
c = await cancelEvent(db, U.Ana.id, ch, m1.id, rec.startsAt + EVENT_LIMITS.liveForMs); assert.equal(c.error, "event-closed", "encerrado não se cancela");
c = await cancelEvent(db, U.Ana.id, ch, m1.id); assert.ok(c.ok, "o autor cancela o seu"); assert.deepEqual(c.value.notify.sort(), [U.Bia.id, U.Eli.id].sort());
// lista dos próximos
r = await post(B, `/evento 3d Mais tarde`); const mB = r.value.message;
let up = listUpcomingEvents(db, U.Ana.id); assert.deepEqual(up.map((q) => q.event.title), ["Do Comandante", "Mais tarde"], "sem cancelados, mais próximo primeiro");
assert.equal(up[0].channelId, ch); assert.equal(up[0].groupName, "Nave"); assert.ok(up[0].channelName.length > 0);
assert.deepEqual(listUpcomingEvents(db, U.Dora.id), [], "de fora não vê nada");
assert.equal(listUpcomingEvents(db, U.Ana.id, T + 2 * DAY + 5 * HOUR).length, 1, "o que já passou da janela some");
// editar não
r = await editMessage(db, store(), U.Ana.id, ch, mA.id, "novo"); assert.equal(r.ok, false); assert.equal(r.error, "not-editable");
// apagar a mensagem apaga o evento
assert.ok((await removeMessage(db, store(), U.Bia.id, ch, mB.id)).ok); assert.equal(getEvent(db, ch, mB.id), null); assert.equal((await answerEvent(db, U.Ana.id, ch, mB.id, "yes")).error, "not-found");

// AutoMod lê título e descrição
assert.ok((await setAutomodRule(db, U.Olga.id, g.id, "words", { enabled: true, words: ["proibida"], action: "delete" }, T)).ok); resetAutomodMemory();
assert.equal((await post(A, `/evento 1h Festa proibida`)).error, "automod", "título");
assert.equal((await post(A, `/evento 1h Festa | palavra proibida`)).error, "automod", "descrição");
assert.ok((await setAutomodRule(db, U.Olga.id, g.id, "words", { enabled: false, words: ["proibida"], action: "delete" }, T)).ok); resetAutomodMemory();
// timeout barra criar
assert.ok((await setMemberTimeout(db, U.Olga.id, g.id, U.Eli.id, 5 * MIN, null, Date.now())).ok);
assert.equal((await post(U.Eli && au(U.Eli), "/evento 1h x")).error, "timeout");
await db.update((d) => { delete d.groups.find((q) => q.id === g.id).timeouts; });

// limite por canal
for (let i = 0; i < EVENT_LIMITS.perChannel + 3; i++) { const q = await post(O, `/evento 5d Lote ${i}`, T + 100 + i); assert.ok(q.ok, `${i}: ${JSON.stringify(q)}`); }
assert.equal(Object.values(db.get().events).filter((q) => q.channelId === ch).length, EVENT_LIMITS.perChannel, "só os 30 mais novos");
await removeEventsOfChannels(db, [ch]); assert.equal(Object.keys(db.get().events ?? {}).length, 0, "apagar o canal apaga os eventos");

// ================= avisos de início =================
r = await post(A, `/evento 1h Churrasco`, T + 200); const ev = r.value.message; const key = `${ch}:${ev.id}`;
await answerEvent(db, U.Bia.id, ch, ev.id, "maybe"); await answerEvent(db, U.Eli.id, ch, ev.id, "no"); await answerEvent(db, U.Olga.id, ch, ev.id, "yes");
const got = []; const deps = { deliver: (rec2, view) => { got.push({ user: rec2.userId, view, rec: rec2 }); return true; } };
const t0 = getEvent(db, ch, ev.id).startsAt;
assert.equal(await runEventNotices(db, deps, t0 - 16 * MIN), 0, "ainda não é hora");
let n = await runEventNotices(db, deps, t0 - 15 * MIN);
assert.equal(n, 3, "Ana (criou), Bia (talvez) e Olga (vou); Eli disse que não vai"); assert.deepEqual(got.map((q) => q.user).sort(), [U.Ana.id, U.Bia.id, U.Olga.id].sort());
assert.equal(got[0].view.kind, "event"); assert.match(got[0].view.text, /Começa em 15 min: Churrasco/); assert.equal(got[0].view.channelId, ch); assert.match(got[0].rec.id, /^evt:/);
assert.equal(await runEventNotices(db, deps, t0 - 14 * MIN), 0, "o aviso de 15 min não se repete"); assert.equal(await runEventNotices(db, deps, t0 - 1000), 0);
got.length = 0; n = await runEventNotices(db, deps, t0 + 1000);
assert.equal(n, 3); assert.match(got[0].view.text, /Começou: Churrasco/);
assert.equal(await runEventNotices(db, deps, t0 + 2000), 0, "o aviso de início não se repete"); assert.ok(getEvent(db, ch, ev.id).notifiedBefore && getEvent(db, ch, ev.id).notifiedStart);
// cancelado não avisa
r = await post(A, `/evento 2h Cancelada`, T + 300); const ev2 = r.value.message; await cancelEvent(db, U.Ana.id, ch, ev2.id);
got.length = 0; const t2 = getEvent(db, ch, ev2.id).startsAt; assert.equal(await runEventNotices(db, deps, t2 - 10 * MIN), 0); assert.equal(got.length, 0);
// servidor dormindo: acordou depois do início -> sem "daqui a 15 min" e, se passou muito, nem o de início
r = await post(A, `/evento 1h Acordou depois`, T + 400); const ev3 = r.value.message; const t3 = getEvent(db, ch, ev3.id).startsAt;
got.length = 0; n = await runEventNotices(db, deps, t3 + 5 * MIN); assert.equal(got.length, 1, "só o de início"); assert.match(got[0].view.text, /Começou/);
r = await post(A, `/evento 1h Acordou muito depois`, T + 500); const ev4 = r.value.message; const t4 = getEvent(db, ch, ev4.id).startsAt;
got.length = 0; await runEventNotices(db, deps, t4 + EVENT_NOTICE.startGraceMs + MIN); assert.equal(got.length, 0, "tarde demais, não avisa"); assert.ok(getEvent(db, ch, ev4.id).notifiedStart, "mas a marca fica (não tenta de novo)");
// quem saiu da constelação não recebe; erro de um não derruba os outros
r = await post(A, `/evento 1h Saiu`, T + 600); const ev5 = r.value.message; await answerEvent(db, U.Bia.id, ch, ev5.id, "yes");
await db.update((d) => { const gr = d.groups.find((q) => q.id === g.id); gr.memberIds = gr.memberIds.filter((id) => id !== U.Bia.id); });
got.length = 0; const t5 = getEvent(db, ch, ev5.id).startsAt; await runEventNotices(db, deps, t5 - 10 * MIN); assert.deepEqual(got.map((q) => q.user), [U.Ana.id], "Bia saiu");
const origErr = console.error; console.error = () => {};
const sent = await sendEventNotices(db, { deliver: (rec2) => { if (rec2.userId === U.Ana.id) throw new Error("x"); return true; } }, [U.Ana.id, U.Olga.id], ch, "t", "evt:x", T); console.error = origErr;
assert.equal(sent, 1, "o erro de um não impede o outro");
assert.equal(eventView(db, getEvent(db, ch, ev5.id), T).status, "upcoming");

const E = au(U.Eli);
// ================= rotas =================
const hub = getChatHub(); const events = []; const origPublish = hub.publish.bind(hub); hub.publish = (rec2, type, body) => { events.push({ rec: [...rec2], type, body }); return origPublish(rec2, type, body); };
async function call(method, p, { params = {}, body, auth } = {}) {
  const route = chatRouter.routes.find((q) => q.method === method && q.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.set = (k, vv) => ((res.headers[k] = vv), res); res.end = () => res;
  const req = { params, body, auth, headers: {}, query: {}, ip: "1.1.1.1" };
  return new Promise((resolve, reject) => { res.json = (val) => ((res.body = val), resolve(res), res); Promise.resolve(route.handlers.at(-1)(req, res, (er) => (er ? reject(er) : resolve(res)))).catch(reject); });
}
let h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/evento 4d Pela rota | com descrição" }, auth: A });
assert.equal(h.statusCode, 201, JSON.stringify(h.body)); const re = h.body.message; assert.equal(re.event.title, "Pela rota");
assert.ok(events.some((q) => q.type === "message" && q.body.message.id === re.id && q.body.message.event), "o evento novo chega a todos");
const before = (await msgs()).length;
h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/eventos" }, auth: E });
assert.equal(h.statusCode, 200); assert.equal(h.body.command.kind, "events"); assert.ok(h.body.command.events.some((q) => q.messageId === re.id)); assert.equal((await msgs()).length, before, "/eventos não vira mensagem");
h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/eventos" }, auth: D }); assert.equal(h.statusCode, 404, "de fora");
h = await call("GET", "/events", { auth: E }); assert.ok(h.body.events.length >= 1); h = await call("GET", "/events", { auth: D }); assert.deepEqual(h.body.events, []);
events.length = 0;
h = await call("PUT", "/:channelId/events/:id/rsvp", { params: { channelId: ch, id: String(re.id) }, body: { answer: "maybe" }, auth: E });
assert.equal(h.statusCode, 200, JSON.stringify(h.body)); assert.equal(h.body.event.counts.maybe, 1);
const ee = events.find((q) => q.type === "event"); assert.ok(ee, "evento SSE event"); assert.equal(ee.body.messageId, re.id); assert.equal(ee.body.channelId, ch); assert.deepEqual(ee.body.event.people.maybe.map((q) => q.id), [U.Eli.id]);
assert.deepEqual(ee.rec.sort(), [...db.get().groups.find((q) => q.id === g.id).memberIds].sort());
h = await call("PUT", "/:channelId/events/:id/rsvp", { params: { channelId: ch, id: String(re.id) }, body: {}, auth: E }); assert.equal(h.statusCode, 200); assert.equal(h.body.event.counts.maybe, 0, "sem answer = tira");
h = await call("PUT", "/:channelId/events/:id/rsvp", { params: { channelId: ch, id: String(re.id) }, body: { answer: "x" }, auth: E }); assert.equal(h.statusCode, 400);
h = await call("PUT", "/:channelId/events/:id/rsvp", { params: { channelId: ch, id: "abc" }, body: { answer: "yes" }, auth: E }); assert.equal(h.statusCode, 404);
h = await call("PUT", "/:channelId/events/:id/rsvp", { params: { channelId: ch, id: String(re.id) }, body: { answer: "yes" }, auth: D }); assert.equal(h.statusCode, 404);
h = await call("GET", "/:channelId/events/:id", { params: { channelId: ch, id: String(re.id) }, auth: E }); assert.equal(h.body.event.title, "Pela rota");
h = await call("POST", "/:channelId/events/:id/cancel", { params: { channelId: ch, id: String(re.id) }, auth: E }); assert.equal(h.statusCode, 403); assert.match(h.body.error, /Só quem criou/);
events.length = 0;
h = await call("POST", "/:channelId/events/:id/cancel", { params: { channelId: ch, id: String(re.id) }, auth: A }); assert.equal(h.statusCode, 200); assert.equal(h.body.event.status, "cancelled");
assert.ok(events.some((q) => q.type === "event" && q.body.event.status === "cancelled"), "o cancelamento chega a todos");
h = await call("PUT", "/:channelId/events/:id/rsvp", { params: { channelId: ch, id: String(re.id) }, body: { answer: "yes" }, auth: E }); assert.equal(h.statusCode, 409);

// ================= o app conhece os comandos =================
const clientCommands = await readFile(new URL("../../client/src/lib/chat/commands.ts", import.meta.url), "utf8");
assert.ok(clientCommands.includes('name: "evento"') && clientCommands.includes('name: "eventos"'), "client/lib/chat/commands.ts espelha /evento e /eventos");
console.log(JSON.stringify({ msg: "routes36 ok" }));
