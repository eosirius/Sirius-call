import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { openJsonStore } from "../.test-build/storage/jsonStore.js";
import { emptyDatabase } from "../.test-build/storage/types.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { createSession, findSession } from "../.test-build/auth/sessions.js";
import { createAuthRouter } from "../.test-build/routes/auth.js";
import { createAccountRouter } from "../.test-build/routes/account.js";
import { createRecoveryRouter } from "../.test-build/routes/recovery.js";

const dir = await mkdtemp(path.join(os.tmpdir(), "e10r-"));
const db = await initDatabase(dir);

// ---- relógio e "provedores" de mentira: guardam o que seria enviado
let T = Date.UTC(2026, 11, 21, 12, 0, 0);
const MIN = 60_000;
const sentMails = []; const sentSms = [];
let failMail = false;
const mailer = { kind: "resend", async send(m) { if (failMail) throw new Error("provedor fora do ar"); sentMails.push(m); } };
const sms = { kind: "log", async send(m) { sentSms.push(m); } };
const deps = { db, mailer, sms, secret: "segredo-de-teste", now: () => T }; // segredo-falso
const lastCode = (list) => /\b(\d{6})\b/.exec(list[list.length - 1].text ?? list[list.length - 1].subject)[1];

async function call(router, method, p, req) {
  const route = router.routes.find((r) => r.method === method && r.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const PASS = "senha-bem-longa-1";
const mkUser = async (name) => registerUser(db, name, PASS);
async function login(user) { // sessão de verdade, como o login faria
  const { token } = await createSession(db, { kind: "user", subjectId: user.id, displayName: user.username }, 3600_000, T);
  return { kind: "user", subjectId: user.id, displayName: user.username, token };
}
const fresh = () => ({ account: createAccountRouter(deps), recovery: createRecoveryRouter(deps) });

// ================= 1. cadastro e login sem e-mail =================
const authRouter = createAuthRouter((_req, _res, next) => next());
let r = await call(authRouter, "POST", "/register", { ip: "9.9.9.1", body: { username: "Sirius", password: PASS }, header: () => "" });
assert.equal(r.statusCode, 201, "cadastro sem e-mail funciona");
const sirius = db.get().users.find((u) => u.usernameKey === "sirius");
assert.equal(sirius.email ?? null, null); assert.equal(sirius.phone ?? null, null);
r = await call(authRouter, "POST", "/login", { ip: "9.9.9.1", body: { username: "sirius", password: PASS } });
assert.equal(r.statusCode, 200, "entra só com usuário e senha");
// conta "antiga" (sem nenhum campo novo) também entra
const legacy = await mkUser("Antiga");
assert.equal(Object.keys(legacy).some((k) => /email|phone|passwordReset/i.test(k)), false);
r = await call(authRouter, "POST", "/login", { ip: "9.9.9.1", body: { username: "Antiga", password: PASS } });
assert.equal(r.statusCode, 200);

// ================= 2. e-mail de recuperação (vincular, confirmar, trocar, remover) =================
{
  let { account } = fresh();
  const A = await login(sirius);
  r = await call(account, "GET", "/", { auth: A });
  assert.equal(r.body.email, null); assert.equal(r.body.emailVerified, false); assert.equal(r.body.canResetByEmail, false);
  assert.deepEqual(r.body.delivery, { email: "resend", sms: "log" });

  r = await call(account, "POST", "/email", { auth: A, body: { value: "isso nao e email", password: PASS } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /E-mail inválido/);
  r = await call(account, "POST", "/email", { auth: A, body: { value: "sirius@exemplo.com", password: "errada-errada" } });
  assert.equal(r.statusCode, 403, "senha errada = 403 (nunca 401, que deslogaria)"); assert.match(r.body.error, /Senha incorreta/);
  assert.equal(sentMails.length, 0);

  r = await call(account, "POST", "/email", { auth: A, body: { value: "  Sirius@Exemplo.COM ", password: PASS } });
  assert.equal(r.statusCode, 200); assert.equal(r.body.value, "sirius@exemplo.com", "normalizado em minúsculas"); assert.equal(r.body.ttlMinutes, 15);
  assert.equal(sentMails.length, 1); assert.equal(sentMails[0].to, "sirius@exemplo.com");
  assert.equal(db.get().users.find((u) => u.id === sirius.id).email ?? null, null, "ainda não vale: falta confirmar");
  r = await call(account, "GET", "/", { auth: A });
  assert.equal(r.body.pendingEmail, "sirius@exemplo.com"); assert.equal(r.body.emailVerified, false);

  // reenvio imediato: espera 60 s
  r = await call(account, "POST", "/email", { auth: A, body: { value: "sirius@exemplo.com", password: PASS } });
  assert.equal(r.statusCode, 429); assert.match(r.body.error, /Aguarde \d+ segundos/);

  const code = lastCode(sentMails);
  const wrong = code === "000000" ? "111111" : "000000";
  r = await call(account, "POST", "/email/confirm", { auth: A, body: { code: wrong } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /incorreto/);
  r = await call(account, "POST", "/email/confirm", { auth: A, body: { code: "12" } });
  assert.equal(r.statusCode, 400, "formato errado conta como erro");
  r = await call(account, "POST", "/email/confirm", { auth: A, body: { code } });
  assert.equal(r.statusCode, 200); assert.equal(r.body.value, "sirius@exemplo.com");
  const u = db.get().users.find((x) => x.id === sirius.id);
  assert.equal(u.email, "sirius@exemplo.com"); assert.equal(u.emailVerifiedAt, T); assert.equal(u.pendingEmail, null);
  r = await call(account, "POST", "/email/confirm", { auth: A, body: { code } });
  assert.equal(r.statusCode, 400, "código de uso único");
  r = await call(account, "GET", "/", { auth: A });
  assert.equal(r.body.email, "sirius@exemplo.com"); assert.equal(r.body.emailVerified, true); assert.equal(r.body.canResetByEmail, true);

  // o código não fica guardado em texto
  assert.equal(JSON.stringify(db.get()).includes(code), false, "só o hash fica no banco");

  // outra conta não pode usar o mesmo e-mail (unicidade)
  const outra = await mkUser("Outra"); const B = await login(outra);
  T += 2 * MIN;
  r = await call(account, "POST", "/email", { auth: B, body: { value: "SIRIUS@exemplo.com", password: PASS } });
  assert.equal(r.statusCode, 409); assert.match(r.body.error, /já está vinculado/);
  // corrida: as duas pedem o mesmo e-mail novo; só a primeira a confirmar fica com ele
  r = await call(account, "POST", "/email", { auth: A, body: { value: "novo@exemplo.com", password: PASS } });
  assert.equal(r.statusCode, 200); const codeA = lastCode(sentMails);
  r = await call(account, "POST", "/email", { auth: B, body: { value: "novo@exemplo.com", password: PASS } });
  assert.equal(r.statusCode, 200); const codeB = lastCode(sentMails);
  assert.equal(db.get().users.find((x) => x.id === sirius.id).email, "sirius@exemplo.com", "o e-mail antigo vale até confirmar o novo");
  r = await call(account, "POST", "/email/confirm", { auth: B, body: { code: codeB } }); assert.equal(r.statusCode, 200);
  r = await call(account, "POST", "/email/confirm", { auth: A, body: { code: codeA } });
  assert.equal(r.statusCode, 409, "o segundo a confirmar perde"); assert.equal(db.get().users.find((x) => x.id === sirius.id).email, "sirius@exemplo.com");
  // desistir de um vínculo pendente
  r = await call(account, "POST", "/email/cancel", { auth: A, body: {} }); assert.equal(r.statusCode, 200);
  r = await call(account, "GET", "/", { auth: A }); assert.equal(r.body.pendingEmail, null);
  // remover o e-mail: pede a senha
  r = await call(account, "POST", "/email/remove", { auth: B, body: { password: "errada-errada" } }); assert.equal(r.statusCode, 403);
  r = await call(account, "POST", "/email/remove", { auth: B, body: { password: PASS } }); assert.equal(r.statusCode, 200);
  assert.equal(db.get().users.find((x) => x.id === outra.id).email, null);
  // liberado: agora o e-mail novo pode ser de outra conta (roteador novo: os limites por pessoa recomeçam)
  account = createAccountRouter(deps); T += 2 * MIN;
  r = await call(account, "POST", "/email", { auth: A, body: { value: "novo@exemplo.com", password: PASS } }); assert.equal(r.statusCode, 200);

  // vencimento (15 min) e trava por tentativas
  const c2 = lastCode(sentMails); T += 16 * MIN;
  r = await call(account, "POST", "/email/confirm", { auth: A, body: { code: c2 } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /venceu/);
  r = await call(account, "POST", "/email", { auth: A, body: { value: "novo@exemplo.com", password: PASS } }); assert.equal(r.statusCode, 200);
  const c3 = lastCode(sentMails); const bad = c3 === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) { r = await call(account, "POST", "/email/confirm", { auth: A, body: { code: bad } }); assert.equal(r.statusCode, 400); }
  r = await call(account, "POST", "/email/confirm", { auth: A, body: { code: c3 } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /Tentativas demais/, "depois de 5 erros nem o código certo vale");
}

// ================= 3. celular (SMS) =================
{
  const { account } = fresh();
  const ana = await mkUser("Ana"); const bia = await mkUser("Bia");
  const A = await login(ana); const B = await login(bia);
  let r = await call(account, "POST", "/phone", { auth: A, body: { value: "12345", password: PASS } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /Celular inválido/);
  r = await call(account, "POST", "/phone", { auth: A, body: { value: "(11) 98888-7777", password: PASS } });
  assert.equal(r.statusCode, 200); assert.equal(r.body.value, "+5511988887777", "assume Brasil");
  assert.equal(sentSms.length, 1); assert.equal(sentSms[0].to, "+5511988887777"); assert.match(sentSms[0].text, /Sirius-call/);
  const code = lastCode(sentSms);
  r = await call(account, "POST", "/phone/confirm", { auth: A, body: { code } }); assert.equal(r.statusCode, 200);
  r = await call(account, "GET", "/", { auth: A });
  assert.equal(r.body.phone, "+5511988887777"); assert.equal(r.body.phoneVerified, true); assert.equal(r.body.canResetBySms, true); assert.equal(r.body.email, null);
  // mesmo número em outra conta (formato diferente): recusado
  r = await call(account, "POST", "/phone", { auth: B, body: { value: "+55 11 98888-7777", password: PASS } });
  assert.equal(r.statusCode, 409); assert.match(r.body.error, /celular/);
  // um código de e-mail não vale para o celular e vice-versa
  r = await call(account, "POST", "/phone/remove", { auth: A, body: { password: PASS } }); assert.equal(r.statusCode, 200);
  assert.equal(db.get().users.find((x) => x.id === ana.id).phone, null);
}

// ================= 4. trocar a senha (confirmação dupla) =================
{
  const { account } = fresh();
  const u = await mkUser("Troca");
  const A = await login(u); const other = await login(u); // duas sessões (dois aparelhos)
  const body = (o) => ({ auth: A, body: { currentPassword: PASS, newPassword: "senha-nova-123", confirmPassword: "senha-nova-123", ...o } });
  let r = await call(account, "POST", "/password", body({ confirmPassword: "senha-nova-124" }));
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /confirmação não é igual/);
  r = await call(account, "POST", "/password", body({ newPassword: "curta", confirmPassword: "curta" }));
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /8 a 128/);
  r = await call(account, "POST", "/password", body({ newPassword: PASS, confirmPassword: PASS }));
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /diferente da atual/);
  r = await call(account, "POST", "/password", body({ newPassword: "1111111111", confirmPassword: "1111111111" }));
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /menos óbvia/);
  r = await call(account, "POST", "/password", body({ newPassword: "TROCA-troca1", confirmPassword: "TROCA-troca1" }));
  assert.equal(r.statusCode, 200, "só é igual ao usuário se for exatamente ele");
  r = await call(account, "POST", "/password", body({ currentPassword: "senha-errada-1", newPassword: "outra-senha-99", confirmPassword: "outra-senha-99" }));
  assert.equal(r.statusCode, 403, "senha atual errada = 403"); assert.match(r.body.error, /senha atual está incorreta/);
  r = await call(account, "POST", "/password", body({ currentPassword: "TROCA-troca1", newPassword: "troca", confirmPassword: "troca" }));
  assert.equal(r.statusCode, 400);
  r = await call(account, "POST", "/password", { auth: A, body: { currentPassword: "TROCA-troca1", newPassword: "Troca", confirmPassword: "Troca" } });
  assert.equal(r.statusCode, 400, "curta demais");
  // sucesso: sessão atual fica, a outra cai
  r = await call(account, "POST", "/password", { auth: A, body: { currentPassword: "TROCA-troca1", newPassword: "senha-nova-123", confirmPassword: "senha-nova-123" } });
  assert.equal(r.statusCode, 200);
  assert.ok(findSession(db, A.token, T), "a sessão em uso continua"); assert.equal(findSession(db, other.token, T), null, "as outras sessões são encerradas");
  r = await call(authRouter, "POST", "/login", { ip: "9.9.9.2", body: { username: "Troca", password: PASS } }); assert.equal(r.statusCode, 401, "senha velha não entra");
  r = await call(authRouter, "POST", "/login", { ip: "9.9.9.2", body: { username: "Troca", password: "senha-nova-123" } }); assert.equal(r.statusCode, 200);

  // por código: sem contato confirmado não dá
  r = await call(account, "POST", "/password/code", { auth: A, body: { channel: "email" } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /Vincule e confirme/);
  r = await call(account, "POST", "/password/code", { auth: A, body: { channel: "fax" } }); assert.equal(r.statusCode, 400);
  // vincula e confirma um e-mail e usa o código (sem digitar a senha atual)
  await call(account, "POST", "/email", { auth: A, body: { value: "troca@exemplo.com", password: "senha-nova-123" } });
  await call(account, "POST", "/email/confirm", { auth: A, body: { code: lastCode(sentMails) } });
  T += 2 * MIN;
  r = await call(account, "POST", "/password/code", { auth: A, body: { channel: "email" } }); assert.equal(r.statusCode, 200);
  const code = lastCode(sentMails); assert.equal(sentMails.at(-1).to, "troca@exemplo.com");
  const B2 = await login(u);
  r = await call(account, "POST", "/password/reset", { auth: A, body: { code, newPassword: "via-codigo-777", confirmPassword: "via-codigo-778" } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /confirmação/);
  const wrong = code === "000000" ? "111111" : "000000";
  r = await call(account, "POST", "/password/reset", { auth: A, body: { code: wrong, newPassword: "via-codigo-777", confirmPassword: "via-codigo-777" } });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /incorreto/);
  r = await call(account, "POST", "/password/reset", { auth: A, body: { code, newPassword: "via-codigo-777", confirmPassword: "via-codigo-777" } });
  assert.equal(r.statusCode, 200);
  assert.ok(findSession(db, A.token, T)); assert.equal(findSession(db, B2.token, T), null);
  r = await call(account, "POST", "/password/reset", { auth: A, body: { code, newPassword: "via-codigo-888", confirmPassword: "via-codigo-888" } });
  assert.equal(r.statusCode, 400, "o código só vale uma vez");
  r = await call(authRouter, "POST", "/login", { ip: "9.9.9.2", body: { username: "Troca", password: "via-codigo-777" } }); assert.equal(r.statusCode, 200);
  // por SMS, com celular confirmado
  await call(account, "POST", "/phone", { auth: A, body: { value: "+351 912 345 678", password: "via-codigo-777" } });
  await call(account, "POST", "/phone/confirm", { auth: A, body: { code: lastCode(sentSms) } });
  r = await call(account, "POST", "/password/code", { auth: A, body: { channel: "phone" } }); assert.equal(r.statusCode, 200);
  assert.equal(sentSms.at(-1).to, "+351912345678");
}

// ================= 5. "Esqueci minha senha" =================
{
  let { account, recovery } = fresh();
  const mail = await mkUser("ComEmail"); const cel = await mkUser("ComCelular"); const nada = await mkUser("SemNada"); const ambos = await mkUser("Ambos");
  for (const [u, ch, val, list] of [[mail, "email", "com@exemplo.com", sentMails], [cel, "phone", "11 97777-6666", sentSms], [ambos, "email", "ambos@exemplo.com", sentMails], [ambos, "phone", "21 96666-5555", sentSms]]) {
    const A = await login(u); T += 2 * MIN;
    await call(account, "POST", `/${ch}`, { auth: A, body: { value: val, password: PASS } });
    await call(account, "POST", `/${ch}/confirm`, { auth: A, body: { code: lastCode(list) } });
  }
  const forgot = (identifier, extra = {}, ip = "7.7.7.1") => call(recovery, "POST", "/forgot", { ip, body: { identifier, ...extra } });
  const reset = (o, ip = "7.7.7.1") => call(recovery, "POST", "/reset", { ip, body: o });
  const mails0 = sentMails.length, sms0 = sentSms.length;

  // sem e-mail nem celular: mensagem clara
  let r = await forgot("SemNada");
  assert.equal(r.statusCode, 200); assert.equal(r.body.status, "no-contact");
  assert.equal(sentMails.length, mails0); assert.equal(sentSms.length, sms0);
  // conta que só tem e-mail pedindo SMS: também "no-contact"
  r = await forgot("ComEmail", { channel: "phone" }); assert.equal(r.body.status, "no-contact");
  // inexistente: resposta igual à de sucesso, nada enviado
  r = await forgot("naoexiste"); assert.equal(r.statusCode, 200); assert.equal(r.body.status, "sent"); assert.equal(sentMails.length, mails0);
  r = await forgot("ninguem@exemplo.com"); assert.equal(r.body.status, "sent"); assert.equal(sentMails.length, mails0);
  r = await forgot("x", { channel: "pombo" }); assert.equal(r.statusCode, 400);
  r = await forgot("   "); assert.equal(r.statusCode, 400);

  // por nome de usuário
  r = await forgot("comemail"); assert.equal(r.body.status, "sent"); assert.equal(r.body.channel, "email"); assert.equal(r.body.ttlMinutes, 15);
  assert.equal(sentMails.length, mails0 + 1); assert.equal(sentMails.at(-1).to, "com@exemplo.com");
  const code = lastCode(sentMails);
  // pedido repetido em menos de 1 min: mesma resposta, sem novo envio
  r = await forgot("comemail"); assert.equal(r.body.status, "sent"); assert.equal(sentMails.length, mails0 + 1);

  // código inválido, senhas diferentes, fraca
  const wrong = code === "000000" ? "111111" : "000000";
  r = await reset({ identifier: "comemail", code: wrong, newPassword: "senha-recuperada-1", confirmPassword: "senha-recuperada-1" }); // segredo-falso
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /incorreto/);
  r = await reset({ identifier: "comemail", code, newPassword: "senha-recuperada-1", confirmPassword: "senha-recuperada-2" }); // segredo-falso
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /confirmação/);
  r = await reset({ identifier: "comemail", code, newPassword: "curta", confirmPassword: "curta" });
  assert.equal(r.statusCode, 400);
  r = await reset({ identifier: "naoexiste", code, newPassword: "senha-recuperada-1", confirmPassword: "senha-recuperada-1" }); // segredo-falso
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /Código inválido/, "não revela quem tem conta");
  // sucesso (agora pelo e-mail digitado, outra forma de achar a conta); as sessões todas caem
  const s1 = await login(mail); const s2 = await login(mail);
  r = await reset({ identifier: "COM@exemplo.com", code, newPassword: "senha-recuperada-1", confirmPassword: "senha-recuperada-1" });
  assert.equal(r.statusCode, 200);
  assert.equal(findSession(db, s1.token, T), null); assert.equal(findSession(db, s2.token, T), null, "todas as sessões encerradas");
  r = await call(authRouter, "POST", "/login", { ip: "9.9.9.3", body: { username: "ComEmail", password: "senha-recuperada-1" } }); assert.equal(r.statusCode, 200); // segredo-falso
  r = await call(authRouter, "POST", "/login", { ip: "9.9.9.3", body: { username: "ComEmail", password: PASS } }); assert.equal(r.statusCode, 401);
  r = await reset({ identifier: "comemail", code, newPassword: "senha-recuperada-9", confirmPassword: "senha-recuperada-9" }); // segredo-falso
  assert.equal(r.statusCode, 400, "código usado não vale de novo");

  // celular: identificador pelo número, canal SMS
  r = await forgot("(11) 97777-6666", { channel: "phone" }); assert.equal(r.body.status, "sent"); assert.equal(r.body.channel, "phone");
  assert.equal(sentSms.at(-1).to, "+5511977776666");
  const smsCode = lastCode(sentSms);
  r = await reset({ identifier: "+55 11 97777 6666", code: smsCode, newPassword: "senha-por-sms-1", confirmPassword: "senha-por-sms-1" });
  assert.equal(r.statusCode, 200);
  // quem tem os dois escolhe o canal
  r = await forgot("ambos", { channel: "phone" }); assert.equal(r.body.status, "sent"); assert.equal(sentSms.at(-1).to, "+5521966665555");
  const m1 = sentMails.length; T += 2 * MIN;
  r = await forgot("ambos", { channel: "email" }); assert.equal(sentMails.length, m1 + 1); assert.equal(sentMails.at(-1).to, "ambos@exemplo.com");
  const newest = lastCode(sentMails);
  r = await reset({ identifier: "ambos", code: lastCode(sentSms), newPassword: "senha-ambos-123", confirmPassword: "senha-ambos-123" });
  assert.equal(r.statusCode, 400, "o código novo invalida o anterior (mesmo de outro canal)");
  r = await reset({ identifier: "ambos", code: newest, newPassword: "senha-ambos-123", confirmPassword: "senha-ambos-123" });
  assert.equal(r.statusCode, 200);

  // vencido
  T += 2 * MIN; r = await forgot("comemail", {}, "7.7.7.50"); assert.equal(sentMails.at(-1).to, "com@exemplo.com"); const old = lastCode(sentMails);
  T += 16 * MIN;
  r = await reset({ identifier: "comemail", code: old, newPassword: "senha-vencida-1", confirmPassword: "senha-vencida-1" });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /venceu/);
  assert.equal(db.get().users.find((u) => u.id === mail.id).passwordReset, null, "código vencido é apagado");

  // trava depois de 5 erros (mesmo com o código certo). Roteador novo: os limites por identificador recomeçam.
  recovery = createRecoveryRouter(deps);
  T += 2 * MIN; await forgot("comemail", {}, "7.7.7.51"); const c5 = lastCode(sentMails); const w5 = c5 === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) { r = await reset({ identifier: "comemail", code: w5, newPassword: "senha-trava-123", confirmPassword: "senha-trava-123" }, "7.7.7." + (10 + i)); assert.equal(r.statusCode, 400); }
  r = await reset({ identifier: "comemail", code: c5, newPassword: "senha-trava-123", confirmPassword: "senha-trava-123" }, "7.7.7.30");
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /Tentativas demais/);
  // pedir outro código destrava
  T += 2 * MIN; await forgot("comemail", {}, "7.7.7.52"); r = await reset({ identifier: "comemail", code: lastCode(sentMails), newPassword: "senha-trava-123", confirmPassword: "senha-trava-123" }, "7.7.7.31");
  assert.equal(r.statusCode, 200);

  // provedor fora do ar: erro claro e nada fica pendente nem bloqueia o próximo pedido
  T += 2 * MIN; failMail = true;
  const errs = console.error; console.error = () => {};
  r = await forgot("comemail", {}, "7.7.7.40"); console.error = errs;
  assert.equal(r.statusCode, 502); assert.match(r.body.error, /Não foi possível enviar/);
  assert.equal(db.get().users.find((u) => u.id === mail.id).passwordReset, null);
  failMail = false; r = await forgot("comemail", {}, "7.7.7.40"); assert.equal(r.body.status, "sent");

  // limite por identificador: o 6º pedido em 1 hora é barrado (cada pedido em IP diferente)
  const { recovery: rec2 } = fresh(); let last;
  for (let i = 0; i < 6; i++) last = await call(rec2, "POST", "/forgot", { ip: "6.6.6." + i, body: { identifier: "SemNada" } });
  assert.equal(last.statusCode, 429);
  // limite por IP
  const { recovery: rec3 } = fresh();
  for (let i = 0; i < 11; i++) last = await call(rec3, "POST", "/forgot", { ip: "5.5.5.5", body: { identifier: "alvo" + i } });
  assert.equal(last.statusCode, 429);
}

// ================= 6. limite de tentativas de senha atual =================
{
  const { account } = fresh();
  const u = await mkUser("Forca"); const A = await login(u);
  let r;
  for (let i = 0; i < 10; i++) r = await call(account, "POST", "/password", { auth: A, body: { currentPassword: "errada-errada-" + i, newPassword: "nova-senha-123", confirmPassword: "nova-senha-123" } });
  assert.equal(r.statusCode, 403);
  r = await call(account, "POST", "/password", { auth: A, body: { currentPassword: PASS, newPassword: "nova-senha-123", confirmPassword: "nova-senha-123" } });
  assert.equal(r.statusCode, 429, "depois de 10 erros, nem a senha certa passa por um tempo");
}

// ================= 7. persistência (arquivo) =================
await db.flush();
const reopened = await openJsonStore(path.join(dir, "db.json"), emptyDatabase);
const sir = reopened.get().users.find((x) => x.usernameKey === "sirius");
assert.equal(sir.email, "sirius@exemplo.com"); assert.ok(sir.emailVerifiedAt);
assert.equal(reopened.get().users.find((x) => x.usernameKey === "antiga").email ?? null, null);
console.log("e-mail, celular, troca de senha e recuperação: ok");
