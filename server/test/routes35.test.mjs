import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore, getMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { postMessage, readMessages, removeMessage, editMessage, pinMessage, readPins } from "../.test-build/chat/chat.js";
import { createGroup, createChannel } from "../.test-build/groups/groups.js";
import { parsePollCommand, POLL_LIMITS, getPoll, removePollsOfChannels } from "../.test-build/chat/polls.js";
import { voteInPoll, closePoll, readPoll } from "../.test-build/chat/pollActions.js";
import { parseWhen } from "../.test-build/chat/reminderTime.js";
import { runReminderCommand, createReminder, listReminders, cancelReminders, fireDueReminders, REMINDER_LIMITS, REMINDER_RETRY } from "../.test-build/chat/reminders.js";
import { reminderArgs, applySlashCommand } from "../.test-build/chat/commands.js";
import { pushPayloadToUser } from "../.test-build/push/push.js";
import { announceReminder } from "../.test-build/push/announce.js";
import { setMemberTimeout } from "../.test-build/groups/moderation.js";
import { setAutomodRule, resetAutomodMemory } from "../.test-build/groups/automod.js";
import { chatRouter } from "../.test-build/routes/chat.js";
import { getChatHub } from "../.test-build/chat/hub.js";

// ================= parseWhen (relógio fixo: quinta, 31/12/2026, 12:00 em Brasília) =================
const brt = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h + 3, mi);
const NOW = brt(2026, 12, 31, 12, 0);
const w = (text) => parseWhen(text, NOW);
const ok = (text, at, rest) => { const x = w(text); assert.ok(x.ok, `${text}: ${JSON.stringify(x)}`); assert.equal(x.dueAt, at, `${text} -> ${new Date(x.dueAt).toISOString()}`); if (rest !== undefined) assert.equal(x.rest, rest, `${text} (texto)`); };
const bad = (text, re) => { const x = w(text); assert.equal(x.ok, false, `${text} devia falhar`); if (re) assert.match(x.message, re, text); };
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
ok("20min tirar a pizza", NOW + 20 * MIN, "tirar a pizza");
ok('20min "tirar a pizza"', NOW + 20 * MIN, '"tirar a pizza"');
ok("2h30m reunião", NOW + 150 * MIN, "reunião");
ok("2h30 reunião", NOW + 150 * MIN, "reunião");
ok("1d x", NOW + DAY, "x");
ok("1d2h x", NOW + DAY + 2 * HOUR, "x");
ok("90s x", NOW + 90_000, "x");
ok("em 5 minutos x", NOW + 5 * MIN, "x");
ok("1 hora x", NOW + HOUR, "x");
ok("2 semanas x", NOW + 14 * DAY, "x");
ok("45m x", NOW + 45 * MIN, "x");
ok("9h x", NOW + 9 * HOUR, "x"); // sem "amanhã"/"às": 9h é daqui a 9 horas
ok("amanhã 9h chamar mãe", brt(2027, 1, 1, 9), "chamar mãe");
ok("amanha às 8h30 x", brt(2027, 1, 1, 8, 30), "x");
ok("amanhã x", brt(2027, 1, 1, 9), "x");
ok("hoje 21:30 x", brt(2026, 12, 31, 21, 30), "x");
ok("hoje 18h x", brt(2026, 12, 31, 18), "x");
ok("depois de amanhã 10h x", brt(2027, 1, 2, 10), "x");
ok("sexta 20h x", brt(2027, 1, 1, 20), "x");
ok("sexta-feira x", brt(2027, 1, 1, 9), "x");
ok("quinta 18h x", brt(2026, 12, 31, 18), "x"); // hoje é quinta e 18h ainda não passou
ok("quinta 9h x", brt(2027, 1, 7, 9), "x"); // 9h de hoje já passou: a próxima quinta
ok("sábado x", brt(2027, 1, 2, 9), "x");
ok("domingo 7h x", brt(2027, 1, 3, 7), "x");
ok("25/12 20:00 x", brt(2027, 12, 25, 20), "x"); // 25/12/2026 já passou: ano que vem
ok("05/01 x", brt(2027, 1, 5, 9), "x");
ok("5/1/2027 8h30 x", brt(2027, 1, 5, 8, 30), "x");
ok("05/01/27 x", brt(2027, 1, 5, 9), "x");
ok("21:30 x", brt(2026, 12, 31, 21, 30), "x");
ok("10:00 x", brt(2027, 1, 1, 10), "x"); // 10:00 de hoje já passou: amanhã
bad("", /Diga quando/); bad("banana", /Diga quando/); bad("20 coisas x", /Diga quando/);
bad("hoje x", /hora/); bad("hoje 8h x", /já passou/); bad("hoje 25h x", /inválido/); bad("hoje 9:75 x", /inválido/);
bad("31/02 x", /Data inválida/); bad("32/01 x", /Data inválida/); bad("10/13 x", /Data inválida/); bad("25/12/2025 10:00 x", /já passou/);
bad("5s x", /10 segundos/); bad("400d x", /1 ano/); bad("26:00", /inválido/);
// quem digita sem texto ainda recebe o horário e o texto vazio é recusado depois
assert.equal(w("20min").rest, "");

// ================= parsePollCommand =================
const pp = (t) => parsePollCommand(t);
let p = pp('"Pizza ou sushi?" | pizza | sushi | hambúrguer');
assert.ok(p.ok); assert.equal(p.poll.question, "Pizza ou sushi?"); assert.deepEqual(p.poll.options, ["pizza", "sushi", "hambúrguer"]); assert.equal(p.poll.anonymous, false); assert.equal(p.poll.multiple, false);
p = pp("Cor? | azul | vermelho --anonima"); assert.ok(p.ok); assert.deepEqual(p.poll.options, ["azul", "vermelho"]); assert.equal(p.poll.anonymous, true);
p = pp("Cor? --multipla | azul | vermelho"); assert.ok(p.ok); assert.equal(p.poll.multiple, true); assert.equal(p.poll.question, "Cor?");
p = pp("Cor? | azul | vermelho —anonima --múltipla"); assert.ok(p.ok); assert.equal(p.poll.anonymous, true); assert.equal(p.poll.multiple, true, "travessão e acento valem");
p = pp("Cor? | --anônima azul | vermelho"); assert.ok(p.ok); assert.deepEqual(p.poll.options, ["azul", "vermelho"]);
p = pp("“Cor?” | ‘azul’ | «vermelho»"); assert.ok(p.ok); assert.equal(p.poll.question, "Cor?"); assert.deepEqual(p.poll.options, ["azul", "vermelho"], "aspas bonitas saem");
p = pp("Prefere --x? | a | b"); assert.ok(p.ok); assert.equal(p.poll.question, "Prefere --x?", "marca desconhecida é texto");
for (const [t, re] of [["", /pergunta/], ['"Só pergunta?"', /pelo menos 2/], ["Q | só uma", /pelo menos 2/], ["Q | a | | b", /vazia/], ["Q | a | A", /duas vezes/], ["Q | a | á", /duas vezes/], [`Q | ${Array.from({ length: 11 }, (_, i) => "o" + i).join(" | ")}`, /No máximo 10/], [`Q | a | ${"x".repeat(POLL_LIMITS.option + 1)}`, /no máximo 100/], [`${"q".repeat(201)} | a | b`, /pergunta tem no máximo/], ["| a | b", /pergunta/]]) { const x = pp(t); assert.equal(x.ok, false, t); assert.match(x.message, re, t); }
assert.ok(pp(`Q | ${Array.from({ length: 10 }, (_, i) => "o" + i).join(" | ")}`).ok, "10 opções cabem");
assert.equal(applySlashCommand("/enquete Q | a | b").kind, "poll"); assert.equal(applySlashCommand("/enquete Q").kind, "error");
assert.equal(applySlashCommand("//enquete Q | a | b").kind, "replace", "// escapa");
assert.equal(reminderArgs("/lembrar 20min x"), "20min x"); assert.equal(reminderArgs("/LEMBRAR"), ""); assert.equal(reminderArgs("  /lembrar lista "), "lista");
assert.equal(reminderArgs("//lembrar x"), null); assert.equal(reminderArgs("/lembrarx"), null); assert.equal(reminderArgs("oi /lembrar x"), null);

// ================= no chat =================
const dir = await mkdtemp(path.join(os.tmpdir(), "e35-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
for (const n of ["Olga", "Ana", "Bia", "Dora"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });
const [O, A, B, D] = [au(U.Olga), au(U.Ana), au(U.Bia), au(U.Dora)];
const g = (await createGroup(db, U.Olga.id, "Nave")).value; const ch = g.channels[0].id;
const OLD = Date.now() - 10 * 86_400_000;
await db.update((d) => {
  const gr = d.groups.find((x) => x.id === g.id);
  for (const u of [U.Ana, U.Bia]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; }
  for (const u of d.users) u.createdAt = OLD;
});
const T = Date.now();
const store = () => getMessageStore();
const post = (a, text, now = T) => postMessage(db, store(), a, ch, text, undefined, undefined, now);
const msgs = async (viewer = A) => (await readMessages(db, store(), viewer.subjectId, ch, {})).value.messages;

// criar
let r = await post(A, '/enquete "Pizza ou sushi?" | pizza | sushi | hambúrguer');
assert.ok(r.ok, JSON.stringify(r));
const m1 = r.value.message;
assert.equal(m1.body, "📊 Pizza ou sushi?"); assert.equal(m1.authorId, U.Ana.id);
assert.deepEqual(m1.poll.options.map((o) => [o.id, o.text, o.votes]), [["o1", "pizza", 0], ["o2", "sushi", 0], ["o3", "hambúrguer", 0]]);
assert.equal(m1.poll.closed, false); assert.equal(m1.poll.createdBy, U.Ana.id); assert.equal(m1.poll.voterCount, 0);
assert.ok(getPoll(db, ch, m1.id), "guardada em Database.polls");
assert.equal((await msgs(B)).at(-1).poll.question, "Pizza ou sushi?", "quem lê o canal vê a enquete");
r = await post(A, "/enquete só uma"); assert.equal(r.error, "bad-command"); assert.match(r.message, /enquete/i);
assert.equal((await msgs()).length, 1, "comando inválido não grava nada");

// votar
let v = await voteInPoll(db, U.Bia.id, ch, m1.id, "o1");
assert.ok(v.ok); assert.deepEqual(v.value.mine, ["o1"]); assert.equal(v.value.poll.options[0].votes, 1); assert.equal(v.value.poll.voterCount, 1);
assert.deepEqual(v.value.poll.options[0].voters, [{ id: U.Bia.id, name: "Bia" }], "enquete aberta mostra quem votou");
v = await voteInPoll(db, U.Bia.id, ch, m1.id, "o1"); assert.deepEqual(v.value.mine, [], "clicar de novo tira o voto"); assert.equal(v.value.poll.voterCount, 0);
await voteInPoll(db, U.Bia.id, ch, m1.id, "o1");
v = await voteInPoll(db, U.Bia.id, ch, m1.id, "o2"); assert.deepEqual(v.value.mine, ["o2"], "escolha única: votar em outra troca");
assert.equal(v.value.poll.options[0].votes, 0); assert.equal(v.value.poll.options[1].votes, 1);
v = await voteInPoll(db, U.Bia.id, ch, m1.id, "o2", true); assert.deepEqual(v.value.mine, ["o2"], "on:true é idempotente"); assert.equal(v.value.poll.options[1].votes, 1);
v = await voteInPoll(db, U.Bia.id, ch, m1.id, "o3", false); assert.deepEqual(v.value.mine, ["o2"], "on:false numa opção sem voto não muda nada");
v = await voteInPoll(db, U.Ana.id, ch, m1.id, "o2"); assert.equal(v.value.poll.options[1].votes, 2); assert.equal(v.value.poll.voterCount, 2);
for (const bad of ["o9", "", null, 3, undefined, "__proto__", { a: 1 }]) { const x = await voteInPoll(db, U.Ana.id, ch, m1.id, bad); assert.equal(x.error, "bad-option", JSON.stringify(bad)); }
assert.equal((await voteInPoll(db, U.Dora.id, ch, m1.id, "o1")).error, "not-found", "quem não é do canal não vota (e não descobre que existe)");
assert.equal((await voteInPoll(db, U.Ana.id, ch, 99999, "o1")).error, "not-found");
assert.equal((await voteInPoll(db, U.Ana.id, ch, (await post(A, "oi")).value.message.id, "o1")).error, "not-found", "mensagem comum não é enquete");
const view = (await msgs(B)).find((m) => m.id === m1.id);
assert.deepEqual(view.poll.mine, ["o2"], "ao ler o histórico, cada pessoa recebe os próprios votos");
assert.deepEqual((await msgs(O)).find((m) => m.id === m1.id).poll.mine, [], "e só os dela");
// votos simultâneos não se perdem
await Promise.all([U.Olga, U.Ana, U.Bia].map((u) => voteInPoll(db, u.id, ch, m1.id, "o3")));
assert.equal(getPoll(db, ch, m1.id).votes[U.Olga.id].join(), "o3"); assert.equal(readPoll(db, U.Ana.id, ch, m1.id).value.poll.options[2].votes, 3);

// anônima: ninguém vê quem votou, nem pelo JSON inteiro
r = await post(B, "/enquete Segredo? | sim | não --anonima"); assert.ok(r.ok);
const an = r.value.message;
assert.equal(an.poll.anonymous, true); assert.equal(an.poll.options[0].voters, undefined);
await voteInPoll(db, U.Ana.id, ch, an.id, "o1"); v = await voteInPoll(db, U.Olga.id, ch, an.id, "o1");
assert.equal(v.value.poll.options[0].votes, 2); assert.deepEqual(v.value.mine, ["o1"]);
const raw = JSON.stringify((await msgs(O)).find((m) => m.id === an.id));
assert.ok(!raw.includes(U.Ana.id), "o id de quem votou não vaza"); assert.ok(!raw.includes('"voters"'));
assert.deepEqual((await msgs(A)).find((m) => m.id === an.id).poll.mine, ["o1"], "mas quem votou recupera o seu voto");

// múltipla escolha
r = await post(A, "/enquete Dias? --multipla | sex | sáb | dom"); assert.ok(r.ok); const mu = r.value.message;
await voteInPoll(db, U.Bia.id, ch, mu.id, "o1"); v = await voteInPoll(db, U.Bia.id, ch, mu.id, "o3");
assert.deepEqual([...v.value.mine].sort(), ["o1", "o3"], "várias opções"); assert.equal(v.value.poll.voterCount, 1, "uma pessoa só");
v = await voteInPoll(db, U.Bia.id, ch, mu.id, "o1"); assert.deepEqual(v.value.mine, ["o3"], "toggle numa opção só");

// encerrar
assert.equal((await closePoll(db, U.Bia.id, ch, m1.id)).error, "forbidden", "membro comum não encerra enquete dos outros");
let c = await closePoll(db, U.Ana.id, ch, m1.id); assert.ok(c.ok); assert.equal(c.value.poll.closed, true); assert.equal(c.value.changed, true); assert.ok(c.value.poll.closedAt > 0);
c = await closePoll(db, U.Ana.id, ch, m1.id); assert.ok(c.ok); assert.equal(c.value.changed, false, "encerrar de novo não avisa de novo");
assert.equal((await voteInPoll(db, U.Bia.id, ch, m1.id, "o1")).error, "poll-closed"); assert.equal((await voteInPoll(db, U.Bia.id, ch, m1.id, "o1", false)).error, "poll-closed", "nem tirar voto");
assert.equal(getPoll(db, ch, m1.id).votes[U.Bia.id].join(), "o3", "o resultado ficou travado");
c = await closePoll(db, U.Olga.id, ch, an.id); assert.ok(c.ok, "o Comandante encerra a enquete de outro (messages.moderate)");
assert.equal((await closePoll(db, U.Dora.id, ch, mu.id)).error, "not-found");
assert.equal((await closePoll(db, U.Ana.id, ch, 99999)).error, "not-found");
// Oficial não encerra a do Comandante (mesma regra de nível de apagar mensagem)
await db.update((d) => { d.groups.find((x) => x.id === g.id).moderatorIds = [U.Bia.id]; });
r = await post(O, "/enquete Do dono? | a | b"); assert.ok(r.ok);
assert.equal((await closePoll(db, U.Bia.id, ch, r.value.message.id)).error, "forbidden", "Oficial não encerra a do Comandante");
c = await closePoll(db, U.Bia.id, ch, mu.id); assert.ok(c.ok, "Oficial encerra a de um Tripulante");
await db.update((d) => { d.groups.find((x) => x.id === g.id).moderatorIds = []; });

// editar não vale; fixar vale; apagar leva a enquete junto
let e = await editMessage(db, store(), U.Ana.id, ch, m1.id, "outro texto", T); assert.equal(e.error, "not-editable"); assert.match(e.message, /Enquetes/);
assert.equal(getPoll(db, ch, m1.id).question, "Pizza ou sushi?");
let pn = await pinMessage(db, store(), U.Olga.id, ch, m1.id, true, T); assert.ok(pn.ok, "enquete se fixa como qualquer mensagem"); assert.equal(pn.value.message.poll.question, "Pizza ou sushi?");
const pins = await readPins(db, store(), U.Bia.id, ch); assert.deepEqual(pins.value[0].poll.mine, ["o3"], "fixadas também trazem o meu voto");
assert.equal((await removeMessage(db, store(), U.Bia.id, ch, m1.id)).error, "forbidden", "só o criador ou a moderação apaga");
assert.ok((await removeMessage(db, store(), U.Ana.id, ch, m1.id)).ok); assert.equal(getPoll(db, ch, m1.id), null, "a enquete some com a mensagem");
assert.equal((await voteInPoll(db, U.Bia.id, ch, m1.id, "o1")).error, "not-found");

// AutoMod lê as opções; modo timeout barra voto
assert.ok((await setAutomodRule(db, U.Olga.id, g.id, "words", { enabled: true, words: ["proibida"], action: "delete" }, T)).ok); resetAutomodMemory();
r = await post(A, "/enquete Quem? | ok | palavra proibida aqui"); assert.equal(r.error, "automod", "opção com palavra barrada");
r = await post(A, "/enquete Proibida? | a | b"); assert.equal(r.error, "automod", "pergunta também");
assert.ok((await setAutomodRule(db, U.Olga.id, g.id, "words", { enabled: false, words: ["proibida"], action: "delete" }, T)).ok); resetAutomodMemory();
r = await post(A, "/enquete Timeout? | a | b", T + 1); assert.ok(r.ok); const tp = r.value.message;
assert.ok((await setMemberTimeout(db, U.Olga.id, g.id, U.Ana.id, 5 * 60_000, null, Date.now())).ok);
assert.equal((await voteInPoll(db, U.Ana.id, ch, tp.id, "o1")).error, "timeout", "em timeout não vota");
assert.ok((await voteInPoll(db, U.Bia.id, ch, tp.id, "o1")).ok);
await db.update((d) => { delete d.groups.find((x) => x.id === g.id).timeouts; });

// só em canal de constelação: conversa direta recusa
// (o canal de DM é "dm:<a>:<b>"; sem amizade o canal nem existe para a pessoa)
r = await postMessage(db, store(), A, `dm:${[U.Ana.id, U.Bia.id].sort().join(":")}`, "/enquete Q | a | b", undefined, undefined, T); assert.equal(r.ok, false);

// limite por canal: 50, as mais antigas saem
const ch2 = (await createChannel(db, U.Olga.id, g.id, "voz2")).value; const c2 = ch2.id ?? ch2.channel?.id ?? ch2;
const chB = db.get().groups.find((x) => x.id === g.id).channels.at(-1).id;
for (let i = 0; i < POLL_LIMITS.perChannel + 3; i++) { const x = await postMessage(db, store(), O, chB, `/enquete Q${i} | a | b`, undefined, undefined, T + 10 + i); assert.ok(x.ok, `${i}: ${JSON.stringify(x)}`); }
assert.equal(Object.values(db.get().polls).filter((x) => x.channelId === chB).length, POLL_LIMITS.perChannel, "teto de 50 por canal");
assert.ok(Object.values(db.get().polls).some((x) => x.channelId === ch), "outros canais não são afetados");
await removePollsOfChannels(db, [chB]); assert.equal(Object.values(db.get().polls).filter((x) => x.channelId === chB).length, 0, "apagar o canal leva as enquetes");

// ================= lembretes =================
const rc = (u, args, now = T) => runReminderCommand(db, u.id, ch, args, now);
let x = await rc(U.Ana, '20min "tirar a pizza"');
assert.ok(x.ok, JSON.stringify(x)); assert.equal(x.kind, "created"); assert.equal(x.reminder.text, "tirar a pizza"); assert.equal(x.reminder.dueAt, T + 20 * MIN); assert.match(x.reminder.id, /^[a-f0-9]{4}$/); assert.match(x.notice, /20 min/); assert.equal(x.reminder.channelId, ch);
const rid = x.reminder.id;
x = await rc(U.Ana, "amanhã 9h chamar mãe"); assert.ok(x.ok);
x = await rc(U.Bia, "5min da Bia"); assert.ok(x.ok);
x = await rc(U.Ana, "lista"); assert.equal(x.kind, "list"); assert.equal(x.reminders.length, 2); assert.equal(x.reminders[0].text, "tirar a pizza", "o que vence primeiro vem primeiro");
assert.ok(!JSON.stringify(x).includes("da Bia"), "só os seus");
assert.equal((await rc(U.Dora, "lista")).ok, false, "quem não é do canal não usa nem a lista"); // 404
assert.equal((await rc(U.Ana, "")).ok, false);
for (const [args, re] of [["20min", /Faltou o texto/], ["banana x", /Diga quando/], ["hoje 8h x", /já passou/], ["cancelar", /Qual lembrete/], ["cancelar zzzz", /Código inválido/], ["cancelar 0000", /Não achei/], [`20min ${"x".repeat(201)}`, /no máximo 200/], ["5s x", /10 segundos/]]) { const y = await rc(U.Ana, args); assert.equal(y.ok, false, args); assert.match(y.message, re, args); }
x = await rc(U.Bia, `cancelar ${rid}`); assert.equal(x.ok, false, "ninguém cancela o lembrete dos outros"); assert.equal(listReminders(db, U.Ana.id).length, 2);
x = await rc(U.Ana, `cancelar #${rid.toUpperCase()}`); assert.ok(x.ok); assert.equal(x.kind, "cancelled"); assert.equal(listReminders(db, U.Ana.id).length, 1);
x = await rc(U.Ana, "cancelar todos"); assert.equal(x.count, 1); assert.equal(listReminders(db, U.Ana.id).length, 0); assert.equal(listReminders(db, U.Bia.id).length, 1, "o da Bia continua");
// limite de 20
for (let i = 0; i < REMINDER_LIMITS.perUser; i++) assert.ok((await rc(U.Ana, `${i + 1}h item ${i}`)).ok);
x = await rc(U.Ana, "1h mais um"); assert.equal(x.ok, false); assert.equal(x.status, 409); assert.match(x.message, /20 lembretes/);
assert.equal(new Set(listReminders(db, U.Ana.id).map((q) => q.id)).size, 20, "códigos únicos");
// o limite vale mesmo com pedidos ao mesmo tempo
await cancelReminders(db, U.Ana.id, "all");
const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => createReminder(db, U.Ana.id, ch, T + (i + 1) * HOUR, `n${i}`, T)));
assert.equal(burst.filter((q) => q.ok).length, 20, "no máximo 20 mesmo em rajada"); await cancelReminders(db, U.Ana.id, "all");

// disparo
await cancelReminders(db, U.Bia.id, "all");
const delivered = [];
const deps = (answer = true) => ({ deliver: (rec, view) => { delivered.push({ rec, view }); return answer; } });
const mk = async (u, ms, text) => (await createReminder(db, u.id, ch, T + ms, text, T)).reminder;
const a1 = await mk(U.Ana, 60_000, "um"); const b1 = await mk(U.Bia, 90_000, "dois"); await mk(U.Ana, 3600_000, "longe");
assert.equal(await fireDueReminders(db, deps(), T + 30_000), 0, "ainda não venceu");
assert.equal(await fireDueReminders(db, deps(), T + 61_000), 1); assert.equal(delivered[0].view.text, "um"); assert.equal(delivered[0].rec.userId, U.Ana.id); assert.equal(delivered[0].view.late, undefined, "no horário: sem 'atrasado'");
assert.equal(listReminders(db, U.Ana.id).length, 1, "o disparado sai da lista"); assert.equal(await fireDueReminders(db, deps(), T + 62_000), 0, "não toca duas vezes");
assert.equal(await fireDueReminders(db, deps(), T + 90_000 + 5 * MIN), 1); assert.equal(delivered.at(-1).view.late, true, "servidor dormiu: avisa atrasado"); assert.equal(delivered.at(-1).rec.userId, U.Bia.id);
// ninguém recebeu: espera e tenta de novo; depois de 24 h desiste
const c1 = await mk(U.Ana, 10 * MIN, "sem ninguém"); const count0 = delivered.length;
assert.equal(await fireDueReminders(db, deps(false), T + 10 * MIN + 1000), 0); assert.equal(delivered.length, count0 + 1);
assert.ok(listReminders(db, U.Ana.id).some((q) => q.id === c1.id), "continua na lista");
assert.equal(await fireDueReminders(db, deps(false), T + 10 * MIN + 30_000), 0); assert.equal(delivered.length, count0 + 1, "só tenta de novo depois de 1 minuto");
assert.equal(await fireDueReminders(db, deps(true), T + 10 * MIN + REMINDER_RETRY.everyMs + 2000), 1, "voltou ao app: recebe"); assert.equal(delivered.at(-1).view.late, undefined, "62 s depois do horário ainda não é atraso");
assert.ok(!listReminders(db, U.Ana.id).some((q) => q.id === c1.id));
const c2x = await mk(U.Ana, 10 * MIN, "desiste"); assert.equal(await fireDueReminders(db, deps(false), T + 10 * MIN + 25 * HOUR), 0);
assert.ok(!listReminders(db, U.Ana.id).some((q) => q.id === c2x.id), "passou de 24 h sem ninguém: some");
// falha ao entregar não derruba o vigia
await mk(U.Ana, 5 * MIN, "boom"); assert.equal(await fireDueReminders(db, { deliver: () => { throw new Error("x"); } }, T + 6 * MIN), 0);
await cancelReminders(db, U.Ana.id, "all");

// ================= entrega: ao vivo ou push =================
const hub = getChatHub(); const sent = [];
const fakeRes = { write: (t) => { sent.push(t); return true; }, end() {} };
const rec = { id: "ab12", userId: U.Ana.id, channelId: ch, text: "tirar a pizza", dueAt: T, createdAt: T };
assert.equal(await announceReminder(rec, { id: "ab12", text: "tirar a pizza", dueAt: T, channelId: ch, createdAt: T }), false, "sem app aberto e sem push configurado: ninguém recebeu");
const off = hub.add({ subjectId: U.Ana.id, res: fakeRes });
assert.equal(await announceReminder(rec, { id: "ab12", text: "tirar a pizza", dueAt: T, channelId: ch, createdAt: T }), true);
off(); const line = sent.join(""); assert.match(line, /^event: reminder\n/); assert.equal(JSON.parse(line.split("data: ")[1]).reminder.text, "tirar a pizza");
// push: o mesmo aviso para Web Push e app, apagando inscrição morta
const pushed = [];
await db.update((d) => { const u = d.users.find((q) => q.id === U.Ana.id); u.pushSubs = [{ endpoint: "https://fcm.googleapis.com/a", p256dh: "x", auth: "y", createdAt: 1 }, { endpoint: "https://fcm.googleapis.com/morta", p256dh: "x", auth: "y", createdAt: 1 }]; u.nativePush = [{ kind: "fcm", token: "t".repeat(30), createdAt: 1 }]; });
const payload = { title: "⏰ Lembrete", body: "tirar a pizza", tag: "reminder:ab12", channelId: ch };
const n = await pushPayloadToUser({ db, keys: { publicKey: "p", privateKey: "k", subject: "mailto:a@b.c" }, isOnline: () => false, send: async (t, pl) => { pushed.push([t.endpoint, pl]); return t.endpoint.endsWith("morta") ? "gone" : "ok"; }, sendNative: async (dev, pl) => { pushed.push([dev.kind, pl]); return "ok"; } }, U.Ana.id, payload);
assert.equal(n, 2, "um por Web Push e um pelo app"); assert.deepEqual(pushed.map((q) => q[0]), ["https://fcm.googleapis.com/a", "https://fcm.googleapis.com/morta", "fcm"]); assert.deepEqual(pushed[0][1], payload);
assert.equal(db.get().users.find((q) => q.id === U.Ana.id).pushSubs.length, 1, "inscrição morta apagada");
assert.equal(await pushPayloadToUser({ db, keys: null, isOnline: () => false }, "ninguem", payload), 0);

// ================= rotas =================
const events = []; const origPublish = hub.publish.bind(hub); hub.publish = (rec2, type, body) => { events.push({ rec: [...rec2], type, body }); return origPublish(rec2, type, body); };
async function call(method, p, { params = {}, body, auth } = {}) {
  const route = chatRouter.routes.find((q) => q.method === method && q.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {} }; res.status = (c) => ((res.statusCode = c), res); res.set = (k, vv) => ((res.headers[k] = vv), res); res.end = () => res;
  const req = { params, body, auth, headers: {}, query: {}, ip: "1.1.1.1" };
  return new Promise((resolve, reject) => { res.json = (val) => ((res.body = val), resolve(res), res); Promise.resolve(route.handlers.at(-1)(req, res, (er) => (er ? reject(er) : resolve(res)))).catch(reject); });
}
const before = (await msgs()).length;
let h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/lembrar 20min tirar a pizza" }, auth: A });
assert.equal(h.statusCode, 200, JSON.stringify(h.body)); assert.equal(h.body.command.kind, "created"); assert.equal(h.body.command.reminder.text, "tirar a pizza");
assert.equal((await msgs()).length, before, "o /lembrar não vira mensagem do canal");
assert.ok(!events.some((q) => q.type === "message" && JSON.stringify(q.body).includes("tirar a pizza")), "nem aparece para os outros");
h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/lembrar lista" }, auth: A }); assert.equal(h.body.command.kind, "list"); assert.equal(h.body.command.reminders.length, 1);
h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/lembrar" }, auth: A }); assert.equal(h.statusCode, 400); assert.match(h.body.error, /Como usar/);
h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/lembrar 1h x" }, auth: D }); assert.equal(h.statusCode, 404);
h = await call("GET", "/reminders", { auth: A }); assert.equal(h.body.reminders.length, 1); const rid2 = h.body.reminders[0].id;
h = await call("POST", "/reminders", { body: { channelId: ch, text: "adiado", afterMs: 10 * MIN }, auth: A }); assert.equal(h.statusCode, 201); assert.equal(h.body.reminder.text, "adiado");
h = await call("POST", "/reminders", { body: { channelId: "nada", text: "x", afterMs: 10 * MIN }, auth: A }); assert.equal(h.statusCode, 404);
h = await call("POST", "/reminders", { body: { channelId: ch, text: "x", afterMs: "10" }, auth: A }); assert.equal(h.statusCode, 400);
h = await call("POST", "/reminders", { body: { channelId: ch, text: "x", afterMs: 1000 }, auth: A }); assert.equal(h.statusCode, 400);
h = await call("DELETE", "/reminders/:id", { params: { id: rid2 }, auth: B }); assert.equal(h.statusCode, 404, "o de outra pessoa");
h = await call("DELETE", "/reminders/:id", { params: { id: "../x" }, auth: A }); assert.equal(h.statusCode, 400);
h = await call("DELETE", "/reminders/:id", { params: { id: rid2 }, auth: A }); assert.equal(h.statusCode, 200);
h = await call("DELETE", "/reminders/:id", { params: { id: "all" }, auth: A }); assert.equal(h.statusCode, 200); assert.equal(listReminders(db, U.Ana.id).length, 0);
h = await call("DELETE", "/reminders/:id", { params: { id: "all" }, auth: A }); assert.equal(h.statusCode, 404);
// enquete pela rota: nasce com 201 e o voto chega ao vivo SEM quem votou nem "mine"
h = await call("POST", "/:channelId/messages", { params: { channelId: ch }, body: { body: "/enquete Rota? | sim | não --anonima" }, auth: A });
assert.equal(h.statusCode, 201, JSON.stringify(h.body)); const rp = h.body.message;
assert.ok(events.some((q) => q.type === "message" && q.body.message.id === rp.id && q.body.message.poll.anonymous), "a enquete nova chega a todos");
events.length = 0;
h = await call("POST", "/:channelId/polls/:id/vote", { params: { channelId: ch, id: String(rp.id) }, body: { option: "o1" }, auth: B });
assert.equal(h.statusCode, 200, JSON.stringify(h.body)); assert.deepEqual(h.body.mine, ["o1"]); assert.equal(h.body.poll.options[0].votes, 1);
const pe = events.find((q) => q.type === "poll"); assert.ok(pe, "evento SSE poll"); assert.equal(pe.body.messageId, rp.id); assert.equal(pe.body.channelId, ch); assert.equal(pe.body.poll.mine, undefined, "o evento não leva o voto de ninguém");
assert.ok(!JSON.stringify(pe.body).includes(U.Bia.id), "anônima: nem o id de quem votou"); assert.deepEqual(pe.rec.sort(), [...db.get().groups.find((q) => q.id === g.id).memberIds].sort());
h = await call("POST", "/:channelId/polls/:id/vote", { params: { channelId: ch, id: String(rp.id) }, body: { option: "o7" }, auth: B }); assert.equal(h.statusCode, 400);
h = await call("POST", "/:channelId/polls/:id/vote", { params: { channelId: ch, id: "abc" }, body: { option: "o1" }, auth: B }); assert.equal(h.statusCode, 404);
h = await call("POST", "/:channelId/polls/:id/vote", { params: { channelId: ch, id: String(rp.id) }, body: { option: "o1" }, auth: D }); assert.equal(h.statusCode, 404);
h = await call("GET", "/:channelId/polls/:id", { params: { channelId: ch, id: String(rp.id) }, auth: B }); assert.deepEqual(h.body.mine, ["o1"]);
h = await call("POST", "/:channelId/polls/:id/close", { params: { channelId: ch, id: String(rp.id) }, auth: B }); assert.equal(h.statusCode, 403); assert.match(h.body.error, /quem criou/);
events.length = 0;
h = await call("POST", "/:channelId/polls/:id/close", { params: { channelId: ch, id: String(rp.id) }, auth: A }); assert.equal(h.statusCode, 200); assert.equal(h.body.poll.closed, true);
assert.equal(events.filter((q) => q.type === "poll").length, 1, "encerrar avisa todos uma vez"); events.length = 0;
h = await call("POST", "/:channelId/polls/:id/close", { params: { channelId: ch, id: String(rp.id) }, auth: A }); assert.equal(h.statusCode, 200); assert.equal(events.length, 0, "encerrar de novo não avisa");
h = await call("POST", "/:channelId/polls/:id/vote", { params: { channelId: ch, id: String(rp.id) }, body: { option: "o2" }, auth: B }); assert.equal(h.statusCode, 409); assert.match(h.body.error, /encerrada/);
h = await call("PATCH", "/:channelId/messages/:id", { params: { channelId: ch, id: String(rp.id) }, body: { body: "x" }, auth: A }); assert.equal(h.statusCode, 400); assert.match(h.body.error, /Enquetes/);

// paridade do app com o servidor
const clientCmd = await readFile(new URL("../../client/src/lib/chat/commands.ts", import.meta.url), "utf8");
assert.ok(clientCmd.includes('name: "enquete"') && clientCmd.includes('name: "lembrar"'), "o app conhece os dois comandos");
console.log(JSON.stringify({ msg: "routes35 ok" }));
