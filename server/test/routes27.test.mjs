import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync, verify, createVerify } from "node:crypto";
import http2 from "node:http2";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { parseFcmServiceAccount, FcmSender } from "../.test-build/push/fcm.js";
import { parseApnsConfig, ApnsSender } from "../.test-build/push/apns.js";
import { webProviderOf, tokenProblem, addNativeToken, dropNativeTokens, configureNativePush, nativeProviders, nativeAvailable, logOncePerMinute, MAX_NATIVE_DEVICES } from "../.test-build/push/native.js";
import { pushNewMessage, configurePush } from "../.test-build/push/push.js";
import { pushRouter } from "../.test-build/routes/push.js";
import { generateVapidKeys } from "../.test-build/push/webpush.js";

const silent = console.error; console.error = () => {};

// ================= 1. FCM =================
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const account = { project_id: "sirius-test", client_email: "bot@sirius-test.iam.gserviceaccount.com", private_key: rsa.privateKey };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
{
  const cfg = parseFcmServiceAccount(b64(account));
  assert.deepEqual([cfg.projectId, cfg.clientEmail], ["sirius-test", "bot@sirius-test.iam.gserviceaccount.com"]);
  for (const bad of ["não é base64 de json", b64({}), b64({ ...account, private_key: "nada" }), b64({ project_id: "x", client_email: "y" })]) {
    let msg = ""; try { parseFcmServiceAccount(bad); } catch (e) { msg = e.message; }
    assert.ok(msg, "recusa " + bad.slice(0, 12)); assert.ok(!msg.includes("BEGIN"), "a chave nunca aparece na mensagem de erro");
  }
}
function fakeGoogle(opts = {}) {
  const calls = []; let tokens = 0;
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url) === "https://oauth2.googleapis.com/token") {
      tokens++; if (opts.tokenFails) return new Response("{}", { status: 400 });
      return new Response(JSON.stringify({ access_token: "ya29.t" + tokens, expires_in: 3600 }), { status: 200 });
    }
    if (opts.network) throw new Error("rede caiu");
    const next = opts.statuses?.shift() ?? 200;
    return new Response(JSON.stringify(opts.bodies?.shift() ?? { name: "ok" }), { status: next });
  };
  return { fetchImpl, calls, get tokens() { return tokens; } };
}
{
  let clock = 1_700_000_000_000; const g = fakeGoogle();
  const fcm = new FcmSender(parseFcmServiceAccount(b64(account)), { fetchImpl: g.fetchImpl, now: () => clock });
  assert.equal(await fcm.send("tok-abc", { title: "# geral · Nave", body: "Ana: oi", tag: "c1", channelId: "c1", threadId: "7" }), "ok");
  // o pedido de token: JWT RS256 assinado com a chave da conta de serviço
  const tokenCall = g.calls[0]; const form = new URLSearchParams(tokenCall.init.body);
  assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [h, c, s] = form.get("assertion").split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { alg: "RS256", typ: "JWT" });
  const claims = JSON.parse(Buffer.from(c, "base64url"));
  assert.deepEqual([claims.iss, claims.aud, claims.scope, claims.iat, claims.exp], [account.client_email, "https://oauth2.googleapis.com/token", "https://www.googleapis.com/auth/firebase.messaging", 1_700_000_000, 1_700_003_600]);
  const v = createVerify("RSA-SHA256"); v.update(`${h}.${c}`); assert.ok(v.verify(rsa.publicKey, Buffer.from(s, "base64url")), "assinatura RS256 confere");
  // o envio
  const sendCall = g.calls[1]; assert.equal(sendCall.url, "https://fcm.googleapis.com/v1/projects/sirius-test/messages:send");
  assert.equal(sendCall.init.headers.Authorization, "Bearer ya29.t1");
  const msg = JSON.parse(sendCall.init.body).message;
  assert.equal(msg.token, "tok-abc"); assert.deepEqual(msg.data, { title: "# geral · Nave", body: "Ana: oi", tag: "c1", channelId: "c1", threadId: "7" });
  assert.equal(msg.android.priority, "HIGH"); assert.ok(Object.values(msg.data).every((x) => typeof x === "string"), "FCM só aceita texto em data");
  assert.equal(msg.notification, undefined, "mensagem só de dados: o app monta o aviso");
  // o token OAuth é reaproveitado
  await fcm.send("tok-abc", { title: "a", body: "b" }); assert.equal(g.tokens, 1, "um token OAuth para vários envios");
  clock += 3_600_000; await fcm.send("tok-abc", { title: "a", body: "b" }); assert.equal(g.tokens, 2, "venceu: pede outro");
}
{
  const mk = (o) => { const g = fakeGoogle(o); return { g, fcm: new FcmSender(parseFcmServiceAccount(b64(account)), { fetchImpl: g.fetchImpl }) }; };
  const P = { title: "t", body: "b" };
  let x = mk({ statuses: [401, 200] }); assert.equal(await x.fcm.send("t", P), "ok", "401: pede outro token e tenta uma vez"); assert.equal(x.g.tokens, 2);
  x = mk({ statuses: [401, 401] }); assert.equal(await x.fcm.send("t", P), "error", "401 de novo: desiste");
  x = mk({ statuses: [404] }); assert.equal(await x.fcm.send("t", P), "gone");
  x = mk({ statuses: [400], bodies: [{ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }] }); assert.equal(await x.fcm.send("t", P), "gone");
  x = mk({ statuses: [400], bodies: [{ error: { status: "INVALID_ARGUMENT", message: "The registration token is not a valid FCM registration token" } }] }); assert.equal(await x.fcm.send("t", P), "gone");
  x = mk({ statuses: [400], bodies: [{ error: { message: "Invalid JSON payload" } }] }); assert.equal(await x.fcm.send("t", P), "error", "mensagem mal montada não apaga o token");
  x = mk({ statuses: [503] }); assert.equal(await x.fcm.send("t", P), "error");
  x = mk({ statuses: [403] }); assert.equal(await x.fcm.send("t", P), "error", "conta de serviço sem permissão: erro, não 'gone'");
  x = mk({ network: true }); assert.equal(await x.fcm.send("t", P), "error");
  x = mk({ tokenFails: true }); assert.equal(await x.fcm.send("t", P), "error");
}

// ================= 2. APNs (servidor HTTP/2 local) =================
const ec = generateKeyPairSync("ec", { namedCurve: "P-256", privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const p8 = Buffer.from(ec.privateKey).toString("base64");
const APN = { keyId: "ABC123DEFG", teamId: "TEAM123456", p8Base64: p8, bundleId: "com.exemplo.siriuscall", production: undefined };
{
  const cfg = parseApnsConfig(APN); assert.equal(cfg.production, false); assert.equal(parseApnsConfig({ ...APN, production: "TRUE" }).production, true);
  for (const bad of [{ keyId: "curto" }, { teamId: "x" }, { bundleId: "a b" }, { p8Base64: Buffer.from("nada").toString("base64") }, { p8Base64: Buffer.from(rsa.privateKey).toString("base64") }]) {
    let msg = ""; try { parseApnsConfig({ ...APN, ...bad }); } catch (e) { msg = e.message; }
    assert.ok(msg, JSON.stringify(Object.keys(bad))); assert.ok(!msg.includes("BEGIN"));
  }
}
{
  const seen = []; let script = [];
  const server = http2.createServer();
  server.on("stream", (stream, headers) => {
    let body = ""; stream.on("data", (d) => (body += d));
    stream.on("end", () => {
      seen.push({ headers, body }); const [status, reason] = script.shift() ?? [200, null];
      stream.respond({ ":status": status, "content-type": "application/json" }); stream.end(reason ? JSON.stringify({ reason }) : "");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); const port = server.address().port;
  let clock = 1_700_000_000_000; const authorities = [];
  const apns = new ApnsSender(parseApnsConfig(APN), { now: () => clock, connect: (a) => (authorities.push(a), http2.connect(`http://127.0.0.1:${port}`)) });
  const TOKEN = "a".repeat(64);
  assert.equal(await apns.send(TOKEN, { title: "# geral · Nave", body: "Ana: oi", channelId: "c1", threadId: "9" }), "ok");
  assert.deepEqual(authorities, ["https://api.sandbox.push.apple.com"], "sem APNS_PRODUCTION usa o sandbox");
  const first = seen[0]; assert.equal(first.headers[":method"], "POST"); assert.equal(first.headers[":path"], `/3/device/${TOKEN}`);
  assert.equal(first.headers["apns-topic"], "com.exemplo.siriuscall"); assert.equal(first.headers["apns-push-type"], "alert"); assert.equal(first.headers["apns-priority"], "10");
  const [hh, cc, ss] = first.headers.authorization.replace("bearer ", "").split(".");
  assert.deepEqual(JSON.parse(Buffer.from(hh, "base64url")), { alg: "ES256", kid: "ABC123DEFG" });
  assert.deepEqual(JSON.parse(Buffer.from(cc, "base64url")), { iss: "TEAM123456", iat: 1_700_000_000 });
  assert.ok(verify("sha256", Buffer.from(`${hh}.${cc}`), { key: createPublicKey(ec.publicKey), dsaEncoding: "ieee-p1363" }, Buffer.from(ss, "base64url")), "assinatura ES256 confere");
  assert.deepEqual(JSON.parse(first.body), { aps: { alert: { title: "# geral · Nave", body: "Ana: oi" }, sound: "default", "thread-id": "c1" }, channelId: "c1", threadId: "9" });
  // o token de provedor é reaproveitado (a Apple recusa renovar com menos de 20 min)
  clock += 10 * 60_000; await apns.send(TOKEN, { title: "a", body: "b" }); assert.equal(seen[1].headers.authorization, first.headers.authorization);
  clock += 40 * 60_000; await apns.send(TOKEN, { title: "a", body: "b" }); assert.notEqual(seen[2].headers.authorization, first.headers.authorization, "passou de 45 min: renova");
  assert.equal(authorities.length, 1, "a mesma conexão HTTP/2 serve a vários avisos");
  const n = seen.length;
  script = [[410, "Unregistered"]]; assert.equal(await apns.send(TOKEN, { title: "a", body: "b" }), "gone");
  script = [[400, "BadDeviceToken"]]; assert.equal(await apns.send(TOKEN, { title: "a", body: "b" }), "gone");
  script = [[400, "BadTopic"]]; assert.equal(await apns.send(TOKEN, { title: "a", body: "b" }), "error", "erro de configuração não apaga o token");
  script = [[500, "InternalServerError"]]; assert.equal(await apns.send(TOKEN, { title: "a", body: "b" }), "error");
  script = [[403, "ExpiredProviderToken"], [200, null]]; const before = seen.length;
  assert.equal(await apns.send(TOKEN, { title: "a", body: "b" }), "ok", "token expirado: renova e tenta uma vez"); assert.equal(seen.length, before + 2);
  assert.notEqual(seen[before].headers.authorization, seen[before + 1].headers.authorization);
  assert.equal(await apns.send("não-é-hex", { title: "a", body: "b" }), "gone"); assert.equal(seen.length, before + 2, "token mal formado nem chega à Apple");
  // produção usa outro endereço
  const prod = new ApnsSender(parseApnsConfig({ ...APN, production: "true" }), { connect: (a) => (authorities.push(a), http2.connect(`http://127.0.0.1:${port}`)) });
  await prod.send(TOKEN, { title: "a", body: "b" }); assert.equal(authorities.at(-1), "https://api.push.apple.com");
  // servidor fora do ar: erro, sem derrubar o processo
  const dead = new ApnsSender(parseApnsConfig(APN), { connect: () => http2.connect("http://127.0.0.1:1"), timeoutMs: 500 });
  assert.equal(await dead.send(TOKEN, { title: "a", body: "b" }), "error");
  assert.equal(n >= 3, true);
  apns.session?.destroy(); prod.session?.destroy(); await new Promise((r) => server.close(r));
}

// ================= 3. roteamento, tokens, avisos =================
assert.equal(webProviderOf("https://fcm.googleapis.com/fcm/send/x"), "fcm"); assert.equal(webProviderOf("https://web.push.apple.com/abc"), "apple");
assert.equal(webProviderOf("https://updates.push.services.mozilla.com/wpush/v2/x"), "mozilla"); assert.equal(webProviderOf("https://x.notify.windows.com/w"), "windows");
assert.equal(webProviderOf("https://evil.example.com"), "other"); assert.equal(webProviderOf("lixo"), "other");
assert.equal(tokenProblem("fcm", "a".repeat(30)), null); assert.ok(tokenProblem("fcm", "curto")); assert.ok(tokenProblem("fcm", 5)); assert.ok(tokenProblem("fcm", "a b".repeat(10)));
assert.equal(tokenProblem("apns", "ab".repeat(32)), null); assert.ok(tokenProblem("apns", "xyz".repeat(20)));
assert.equal(logOncePerMinute("k", "m", 1000), true); assert.equal(logOncePerMinute("k", "m", 30_000), false); assert.equal(logOncePerMinute("k", "m", 62_000), true);

const dir = await mkdtemp(path.join(os.tmpdir(), "e27-"));
const db = await initDatabase(dir);
for (const n of ["Ana", "Beto", "Cris"]) await registerUser(db, n, "senha-bem-longa-1");
const U = Object.fromEntries(db.get().users.map((u) => [u.username, u]));
const TOK = (c) => c.repeat(40);
assert.equal(await addNativeToken(db, U.Ana.id, "fcm", TOK("a"), "SiriusAndroid/1.0", 1), null);
assert.match(await addNativeToken(db, U.Ana.id, "fcm", "x", undefined, 1), /inválido/); assert.match(await addNativeToken(db, "naoexiste", "fcm", TOK("a"), undefined, 1), /não encontrada/);
await addNativeToken(db, U.Beto.id, "fcm", TOK("a"), undefined, 2);
assert.equal(U.Ana.nativePush.length, 0, "o mesmo token só pertence a uma conta"); assert.equal(U.Beto.nativePush.length, 1);
await addNativeToken(db, U.Beto.id, "fcm", TOK("a"), undefined, 3); assert.equal(U.Beto.nativePush.length, 1, "renovar não duplica");
for (let i = 0; i < 8; i++) await addNativeToken(db, U.Cris.id, "fcm", TOK(String(i)), undefined, 10 + i);
assert.equal(U.Cris.nativePush.length, MAX_NATIVE_DEVICES); assert.equal(U.Cris.nativePush.at(-1).token, TOK("7"), "fica com os mais recentes");
await addNativeToken(db, U.Cris.id, "apns", "ab".repeat(32), undefined, 99);
await dropNativeTokens(db, U.Cris.id, "fcm", [TOK("7")]); assert.ok(!U.Cris.nativePush.some((d) => d.token === TOK("7")) && U.Cris.nativePush.some((d) => d.kind === "apns"), "apaga só o do tipo e do token");

// pushNewMessage: Web Push + FCM + APNs, payload único, token morto apagado, só nativo (sem VAPID)
{
  const { createGroup } = await import("../.test-build/groups/groups.js");
  const g = (await createGroup(db, U.Ana.id, "Nave")).value; const ch = g.channels[0].id;
  await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); for (const u of [U.Beto, U.Cris]) { gr.memberIds.push(u.id); gr.memberInfo[u.id] = { joinedAt: 1, via: "invite" }; } });
  const cris = db.get().users.find((u) => u.username === "Cris"); cris.nativePush = [{ kind: "fcm", token: TOK("f"), createdAt: 1 }, { kind: "fcm", token: TOK("g"), createdAt: 1 }, { kind: "apns", token: "cd".repeat(32), createdAt: 1 }];
  const beto = db.get().users.find((u) => u.username === "Beto"); beto.nativePush = []; beto.pushSubs = [{ endpoint: "https://fcm.googleapis.com/fcm/send/b", p256dh: "x", auth: "y", createdAt: 1 }];
  const sent = []; const webSent = [];
  const deps = { db, keys: null, isOnline: () => false,
    send: async (t, p) => (webSent.push(p), "ok"),
    sendNative: async (d, p) => (sent.push([d.kind, d.token, p]), d.token === TOK("g") ? "gone" : "ok") };
  const msg = { channelId: ch, authorId: U.Ana.id, authorName: "Ana", body: "oi pessoal", mentions: [], threadId: 42 };
  let n = await pushNewMessage(deps, msg, [U.Ana.id, U.Beto.id, U.Cris.id]);
  assert.equal(sent.length, 3, "dois FCM e um APNs da Cris"); assert.equal(webSent.length, 0, "sem chaves VAPID o Web Push fica de fora");
  assert.equal(n, 2, "contou só os entregues");
  assert.deepEqual(sent[0][2], { title: "# " + g.channels[0].name + " · Nave", body: "Ana: oi pessoal", tag: ch, channelId: ch, threadId: "42" });
  assert.ok(!cris.nativePush.some((d) => d.token === TOK("g")), "token 'gone' apagado"); assert.equal(cris.nativePush.length, 2);
  // com chaves, o Web Push do Beto também sai, com o mesmo payload
  const keys = { ...generateVapidKeys(), subject: "mailto:a@b.co" }; webSent.length = 0; sent.length = 0;
  n = await pushNewMessage({ ...deps, keys }, { ...msg, threadId: null }, [U.Beto.id, U.Cris.id]);
  assert.equal(webSent.length, 1); assert.equal(webSent[0].threadId, undefined, "sem tópico, sem threadId"); assert.equal(sent.length, 2);
  // quem está com o app aberto não recebe
  sent.length = 0; await pushNewMessage({ ...deps, isOnline: (id) => id === U.Cris.id }, msg, [U.Cris.id]); assert.equal(sent.length, 0);
  // nível "nenhum" silencia também o app nativo
  cris.notify = { dm: "all", groups: { [g.id]: "none" }, channels: {} };
  await pushNewMessage(deps, msg, [U.Cris.id]); assert.equal(sent.length, 0);
}

// ================= 4. rotas =================
async function call(m, p, req, skipSession = false) {
  let route = pushRouter.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p}`);
  if (skipSession) route = { ...route, handlers: route.handlers.slice(1) };
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => { res.json = (b) => ((res.body = b), resolve(res), res); const next = (e) => { if (e) return reject(e); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); }; next(); });
}
const ana = { kind: "user", subjectId: U.Ana.id, displayName: "Ana" }; const guest = { kind: "guest", subjectId: "g-1", displayName: "V" };
const R = (m, p, auth, body = {}) => call(m, p, { auth, body, header: () => "SiriusAndroid/1.0" });
configureNativePush({}); assert.deepEqual(nativeProviders(), { fcm: false, apns: false }); assert.equal(nativeAvailable(), false);
let r = await R("POST", "/fcm", ana, { token: TOK("z") }); assert.equal(r.statusCode, 503, "sem FCM configurado");
r = await R("GET", "/status", ana); assert.deepEqual(r.body, { providers: { web: false, fcm: false, apns: false }, deviceCounts: { web: 0, fcm: 0, apns: 0 } });
configureNativePush({}, { fcm: new FcmSender(parseFcmServiceAccount(b64(account)), { fetchImpl: fakeGoogle().fetchImpl }), apns: null });
assert.deepEqual(nativeProviders(), { fcm: true, apns: false }); assert.equal(nativeAvailable(), true);
r = await R("POST", "/fcm", ana, { token: TOK("z") }); assert.equal(r.statusCode, 200);
r = await R("POST", "/fcm", ana, { token: "curto" }); assert.equal(r.statusCode, 400);
r = await R("POST", "/fcm", ana, {}); assert.equal(r.statusCode, 400);
r = await R("POST", "/apns", ana, { token: "ab".repeat(32) }); assert.equal(r.statusCode, 503, "APNs não configurado");
r = await R("GET", "/status", ana); assert.deepEqual(r.body.deviceCounts, { web: 0, fcm: 1, apns: 0 }); assert.deepEqual(r.body.providers, { web: false, fcm: true, apns: false });
r = await R("DELETE", "/fcm", ana, { token: TOK("z") }); assert.equal(r.statusCode, 200); assert.equal(U.Ana.nativePush.length, 0);
r = await R("DELETE", "/fcm", ana, { token: 5 }); assert.equal(r.statusCode, 200, "apagar token estranho não quebra");
// convidado: só conta (requireAccount)
{
  const { requireAccount } = await import("../.test-build/middleware/requireSession.js"); let nexted = false;
  const res = { statusCode: 200 }; res.status = (c) => ((res.statusCode = c), res); res.json = () => res;
  requireAccount({ auth: guest }, res, () => (nexted = true)); assert.equal(res.statusCode, 403); assert.equal(nexted, false, "convidado barrado antes do handler");
}
// limite de registros (10/hora por tipo e pessoa)
let last = 200; for (let i = 0; i < 12; i++) { last = (await R("POST", "/fcm", ana, { token: TOK("q") })).statusCode; } assert.equal(last, 429);
// alias do Web Push: sem VAPID configurado, 503 igual ao /api/notifications/push
configurePush(null); r = await R("POST", "/vapid", { ...ana, subjectId: U.Beto.id }, { endpoint: "https://fcm.googleapis.com/x", keys: {} }); assert.equal(r.statusCode, 503);
configurePush({ ...generateVapidKeys(), subject: "mailto:a@b.co" });
r = await R("POST", "/vapid", { ...ana, subjectId: U.Beto.id }, { endpoint: "https://evil.example.com/x", keys: { p256dh: "a", auth: "b" } }); assert.equal(r.statusCode, 400, "endereço fora da lista é recusado");
configurePush(null); configureNativePush({});
console.error = silent;
console.log("routes27 ok");
