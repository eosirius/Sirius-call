import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { createSession, newId } from "../.test-build/auth/sessions.js";
import { groupsRouter } from "../.test-build/routes/groups.js";
import { createGroup, pruneGuestMembers, leaveGroup } from "../.test-build/groups/groups.js";
import { createInvite, joinWithInvite } from "../.test-build/groups/invites.js";
import { createRole } from "../.test-build/groups/customRoles.js";
import { setMemberRole } from "../.test-build/groups/groups.js";
import { buildGroupViews } from "../.test-build/groups/view.js";
import { welcomePending, memberWelcomeView } from "../.test-build/groups/welcome.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e29-"));
const db = await initDatabase(dir);
const ana = await registerUser(db, "Ana", "senha-bem-longa-1");
const bia = await registerUser(db, "Bia", "senha-bem-longa-1");
const caio = await registerUser(db, "Caio", "senha-bem-longa-1");
const dani = await registerUser(db, "Dani", "senha-bem-longa-1");
const A = { kind: "user", subjectId: ana.id, displayName: "Ana" };
const au = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username });

async function call(m, p, req) {
  const route = groupsRouter.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p}`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => { res.json = (b) => ((res.body = b), resolve(res), res); const next = (e) => { if (e) return reject(e); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); }; next(); });
}
const R = (m, p, auth, params, body = {}) => call(m, p, { auth, params, body, query: {}, ip: "1.1.1.1" });

const g = (await createGroup(db, ana.id, "Nave")).value;
const gid = g.id; const ch1 = g.channels[0].id;
const group = () => db.get().groups.find((x) => x.id === gid);
const invite = (await createInvite(db, ana.id, gid, { ttlMs: null, maxUses: null })).value;
const join = async (subjectId) => (await joinWithInvite(db, subjectId, invite.code)).value;
// Bia já está na constelação ANTES de o Acolhimento existir
await join(bia.id);
const role = (await createRole(db, ana.id, gid, { name: "Membro Ativo", color: "green", permissions: [] })).value;
const role2 = (await createRole(db, ana.id, gid, { name: "Jogador", color: "blue", permissions: [] })).value;

const cfg = (over = {}) => ({
  enabled: true, title: "Bem-vindo à Nave", description: "Responda rápido", image: "g:sol",
  questions: [
    { text: "Você joga toda semana?", type: "single_choice", required: true, options: [{ label: "Sim", roleId: role.id }, { label: "Não" }] },
    { text: "Quais jogos?", type: "multiple_choice", required: false, options: [{ label: "Roblox", roleId: role2.id }, { label: "Minecraft" }, { label: "Outro" }] },
    { text: "Algo sobre você?", type: "text", required: false },
    { text: "Onde quer começar?", type: "channel_select", required: false, channelId: ch1 },
  ], ...over });

// ---- configurar: só o Comandante
let r = await R("GET", "/:groupId/welcome", A, { groupId: gid }); assert.equal(r.body.welcome, null); assert.equal(r.body.pending, false); assert.equal(r.body.config, null, "dono vê config (vazia)");
r = await R("PUT", "/:groupId/welcome", au(bia), { groupId: gid }, cfg()); assert.equal(r.statusCode, 403, "membro comum não configura");
await setMemberRole(db, ana.id, gid, bia.id, "moderator");
r = await R("PUT", "/:groupId/welcome", au(bia), { groupId: gid }, cfg()); assert.equal(r.statusCode, 403, "Oficial também não (só o Comandante, porque uma resposta pode dar cargo)");
await setMemberRole(db, ana.id, gid, bia.id, "member");
r = await R("PUT", "/:groupId/welcome", au(dani), { groupId: gid }, cfg()); assert.equal(r.statusCode, 404, "quem não é da constelação");

// ---- validação
const bad = async (over, re) => { const x = await R("PUT", "/:groupId/welcome", A, { groupId: gid }, over); assert.equal(x.statusCode, 400, JSON.stringify(over).slice(0, 80)); if (re) assert.match(x.body.error, re); };
await bad({ ...cfg(), enabled: "sim" }, /ligado/);
await bad(cfg({ title: "" }), /título/);
await bad(cfg({ title: "x".repeat(101) }), /100/);
await bad(cfg({ description: "x".repeat(501) }), /500/);
await bad(cfg({ questions: [] }), /pelo menos uma/);
await bad(cfg({ image: "u:abc" }), /Imagem/);
await bad(cfg({ questions: [{ text: "q", type: "voto", required: true }] }), /tipo/);
await bad(cfg({ questions: [{ text: "", type: "text" }] }), /texto/);
await bad(cfg({ questions: [{ text: "x".repeat(201), type: "text" }] }), /200/);
await bad(cfg({ questions: [{ text: "q", type: "single_choice", options: [{ label: "só uma" }] }] }), /2 a 10/);
await bad(cfg({ questions: [{ text: "q", type: "single_choice", options: [{ label: "a" }, { label: "A" }] }] }), /repetidas/);
await bad(cfg({ questions: [{ text: "q", type: "single_choice", options: [{ label: "a", roleId: "nope" }, { label: "b" }] }] }), /cargo/);
await bad(cfg({ questions: [{ text: "q", type: "channel_select", channelId: "nope" }] }), /canal/);
await bad(cfg({ questions: Array.from({ length: 11 }, () => ({ text: "q", type: "text" })) }), /No máximo 10/);
await bad({ ...cfg(), questions: "x" }, /inválidas/);
// desligado pode ficar vazio
r = await R("PUT", "/:groupId/welcome", A, { groupId: gid }, { enabled: false, title: "", description: "", questions: [] }); assert.equal(r.statusCode, 200);

// ---- ligar: quem já estava (Bia) nunca vê
const t0 = Date.now();
r = await R("PUT", "/:groupId/welcome", A, { groupId: gid }, cfg()); assert.equal(r.statusCode, 200); assert.ok(r.body.config.since >= t0);
const since = group().welcomeScreen.since;
assert.equal(welcomePending(group(), bia.id), false, "membro antigo não é incomodado");
assert.equal(welcomePending(group(), ana.id), false, "o Comandante nunca");
// editar de novo (ligado) não recomeça o "desde quando"
await new Promise((res) => setTimeout(res, 5));
await R("PUT", "/:groupId/welcome", A, { groupId: gid }, cfg({ description: "outra" })); assert.equal(group().welcomeScreen.since, since);
const qs = group().welcomeScreen.questions; assert.ok(qs.every((q) => /^[A-Za-z0-9_-]{1,40}$/.test(q.id)), "ids gerados");

// ---- entra gente nova
await join(caio.id); assert.equal(welcomePending(group(), caio.id), true);
const guest = (await createSession(db, { kind: "guest", subjectId: newId("gst"), displayName: "Visita" }, 3_600_000)).session; await join(guest.subjectId);
assert.equal(welcomePending(group(), guest.subjectId), true, "convidado também vê");
const views = (id) => buildGroupViews(db.get().groups.filter((x) => x.memberIds.includes(id)), [], id).find((v) => v.id === gid);
assert.equal(views(caio.id).welcomePending, true); assert.equal(views(bia.id).welcomePending, false); assert.equal(views(ana.id).welcomePending, false);

// o que o membro vê não traz o cargo de cada opção
r = await R("GET", "/:groupId/welcome", au(caio), { groupId: gid });
assert.equal(r.body.pending, true); assert.equal(r.body.config, undefined, "membro não vê a configuração");
assert.ok(!JSON.stringify(r.body).includes(role.id), "nenhum id de cargo vaza"); assert.equal(r.body.welcome.canSkipAll, false); assert.equal(r.body.welcome.questions.length, 4);
r = await R("GET", "/:groupId/welcome", A, { groupId: gid }); assert.ok(r.body.config.questions[0].options[0].roleId, "o Comandante vê os cargos");
r = await R("GET", "/:groupId/welcome", au(dani), { groupId: gid }); assert.equal(r.statusCode, 404);
const [q1, q2, q3, q4] = r.statusCode === 404 ? group().welcomeScreen.questions : [];
const sim = q1.options[0].id, nao = q1.options[1].id;

// ---- responder
const post = (who, body) => R("POST", "/:groupId/welcome/answers", who, { groupId: gid }, body);
r = await post(au(caio), { answers: {} }); assert.equal(r.statusCode, 400); assert.match(r.body.error, /Responda: Você joga/, "obrigatória");
r = await post(au(caio), { skip: true }); assert.equal(r.statusCode, 400, "não pula com obrigatória");
r = await post(au(caio), { answers: { [q1.id]: "lixo" } }); assert.equal(r.statusCode, 400, "opção que não existe");
r = await post(au(caio), { answers: { [q1.id]: sim, naoexiste: "x" } }); assert.equal(r.statusCode, 400, "pergunta que não existe");
r = await post(au(caio), { answers: { [q1.id]: [sim] } }); assert.equal(r.statusCode, 400, "lista onde só cabe uma");
r = await post(au(caio), { answers: { [q1.id]: sim, [q2.id]: [q2.options[0].id, q2.options[0].id] } }); assert.equal(r.statusCode, 400, "repetida");
r = await post(au(caio), { answers: { [q1.id]: sim, [q3.id]: "x".repeat(501) } }); assert.equal(r.statusCode, 400, "texto longo"); 
r = await post(au(caio), { answers: { [q1.id]: sim, [q4.id]: "canal-que-nao-existe" } }); assert.equal(r.statusCode, 400, "canal inexistente");
assert.equal(group().welcomeAnswers, undefined, "erro não grava nada"); assert.deepEqual(group().roleAssignments ?? {}, {});
r = await post(au(dani), { answers: {} }); assert.equal(r.statusCode, 404, "quem não é membro");


r = await post(au(caio), { answers: { [q1.id]: sim, [q2.id]: [q2.options[0].id, q2.options[1].id], [q3.id]: "  gosto de   jogar \n", [q4.id]: ch1 } });
assert.equal(r.statusCode, 200); assert.equal(r.body.channelId, ch1); assert.deepEqual(r.body.roleIds.sort(), [role.id, role2.id].sort(), "dois cargos, um de cada pergunta");
assert.deepEqual(group().roleAssignments[caio.id].sort(), [role.id, role2.id].sort());
assert.equal(group().welcomeAnswers[caio.id].answers[q3.id], "gosto de jogar", "texto limpo");
assert.equal(welcomePending(group(), caio.id), false);
r = await post(au(caio), { answers: { [q1.id]: nao } }); assert.equal(r.statusCode, 409, "só uma vez");
assert.equal(views(caio.id).welcomePending, false);

// convidado: responde, mas cargo não vale
r = await post({ kind: "guest", subjectId: guest.subjectId, displayName: "Visita" }, { answers: { [q1.id]: sim } }); assert.equal(r.statusCode, 200); assert.deepEqual(r.body.roleIds, [], "convidado não tem cargo");
assert.equal(group().roleAssignments[guest.subjectId], undefined);

// sair e voltar: não vê de novo, mas perde o cargo (como sempre)
await leaveGroup(db, caio.id, gid); assert.equal(group().roleAssignments?.[caio.id], undefined);
await join(caio.id); assert.equal(welcomePending(group(), caio.id), false, "respondeu uma vez, não vê de novo");
assert.ok(group().welcomeAnswers[caio.id]);

// ---- pular tudo só quando nenhuma pergunta é obrigatória; um cargo apagado no meio do caminho é ignorado
await join(dani.id);
const all = cfg({ questions: cfg().questions.map((q) => ({ ...q, required: false, id: undefined })) });
all.questions = group().welcomeScreen.questions.map((q) => ({ ...q, required: false }));
r = await R("PUT", "/:groupId/welcome", A, { groupId: gid }, all); assert.equal(r.statusCode, 200);
assert.equal(memberWelcomeView(group()).canSkipAll, true);
assert.equal(welcomePending(group(), dani.id), true, "continua pendente");
r = await post(au(dani), { skip: true }); assert.equal(r.statusCode, 200); assert.equal(group().welcomeAnswers[dani.id].skipped, true);
assert.equal(welcomePending(group(), dani.id), false);
// cargo apagado depois de configurar
const eva = await registerUser(db, "Eva", "senha-bem-longa-1");
await join(eva.id);
await db.update((d) => { const gr = d.groups.find((x) => x.id === gid); gr.roles = gr.roles.filter((x) => x.id !== role.id); });
r = await post(au(eva), { answers: { [q1.id]: sim } }); assert.equal(r.statusCode, 200); assert.deepEqual(r.body.roleIds, [], "cargo que sumiu é ignorado");

// ---- respostas para o Comandante
r = await R("GET", "/:groupId/welcome/answers", au(bia), { groupId: gid }); assert.equal(r.statusCode, 403);
r = await R("GET", "/:groupId/welcome/answers", A, { groupId: gid }); assert.equal(r.statusCode, 200);
const byName = Object.fromEntries(r.body.answers.map((a) => [a.name, a]));
assert.deepEqual(Object.keys(byName).sort(), ["Caio", "Dani", "Eva", "Visita"]); assert.equal(byName.Dani.skipped, true);
assert.deepEqual(byName.Caio.answers.map((a) => [a.question, a.answer]), [["Você joga toda semana?", "Sim"], ["Quais jogos?", "Roblox, Minecraft"], ["Algo sobre você?", "gosto de jogar"], ["Onde quer começar?", "# " + g.channels[0].name]]);

all.questions = all.questions.map((q) => ({ ...q, options: q.options.map(({ roleId, ...o }) => (roleId === role.id ? o : { ...o, roleId })) }));
// ---- desligar esconde; ligar de novo recomeça o "desde quando" (quem entrou antes da religação não vê)
await R("PUT", "/:groupId/welcome", A, { groupId: gid }, { ...all, enabled: false });
const frank = await registerUser(db, "Frank", "senha-bem-longa-1"); await join(frank.id);
assert.equal(welcomePending(group(), frank.id), false, "desligado"); assert.equal(memberWelcomeView(group()), null);
await new Promise((res) => setTimeout(res, 5));
await R("PUT", "/:groupId/welcome", A, { groupId: gid }, all); assert.equal(welcomePending(group(), frank.id), false, "entrou enquanto estava desligado");

// ---- convidados que vão embora levam as respostas junto
await db.update((d) => { for (const s of d.sessions) if (s.subjectId === guest.subjectId) s.expiresAt = 1; });
await pruneGuestMembers(db); assert.equal(group().welcomeAnswers[guest.subjectId], undefined);

console.log("routes29 ok");
