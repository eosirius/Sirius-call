import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { b64u, fromB64u, encryptPayload, generateVapidKeys, vapidJwt, vapidProblem, isAllowedEndpoint, sendPush } from "../.test-build/push/webpush.js";
import { pushNewMessage, addSubscription, dropSubscription, configurePush, pushPublicKey, MAX_SUBSCRIPTIONS } from "../.test-build/push/push.js";
import { levelFor, shouldNotify, parsePatch, applyPatch } from "../.test-build/notify/prefs.js";
import { notificationsRouter } from "../.test-build/routes/notifications.js";
import { getDb } from "../.test-build/storage/database.js";

// ================= 1. cifra (RFC 8291, Apêndice A) =================
{
  const plain = Buffer.from("When I grow up, I want to be a watermelon");
  const eph = createECDH("prime256v1"); eph.setPrivateKey(fromB64u("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
  const body = encryptPayload(plain, "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { salt: fromB64u("DGv6ra1nlYgDCS1FRnbzlw"), ephemeral: eph });
  assert.equal(b64u(body), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN", "igual ao vetor do RFC 8291");
}
// ida e volta com chaves novas: o aparelho (com a chave privada dele) lê o que o servidor cifrou
function decrypt(body, uaPriv, uaPub, authSecret) {
  const salt = body.subarray(0, 16); const idlen = body[20]; const asPub = body.subarray(21, 21 + idlen); const data = body.subarray(21 + idlen);
  assert.equal(body.readUInt32BE(16), 4096); assert.equal(idlen, 65);
  const ua = createECDH("prime256v1"); ua.setPrivateKey(uaPriv);
  const shared = ua.computeSecret(asPub);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPub, asPub]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(data.subarray(data.length - 16));
  const out = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
  assert.equal(out[out.length - 1], 2, "marca do último registro"); return out.subarray(0, out.length - 1);
}
function newDevice() {
  const e = createECDH("prime256v1"); e.generateKeys(); const auth = Buffer.from(Array.from({ length: 16 }, (_, i) => i * 7 + 1));
  return { priv: e.getPrivateKey(), pub: e.getPublicKey(), auth, sub: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: b64u(e.getPublicKey()), auth: b64u(auth) } };
}
{
  const dev = newDevice();
  const msg = JSON.stringify({ title: "# geral · Nave", body: "Mara: oi, tudo bem? 🚀" });
  const body = encryptPayload(Buffer.from(msg), dev.sub.p256dh, dev.sub.auth);
  assert.equal(decrypt(body, dev.priv, dev.pub, dev.auth).toString(), msg, "ida e volta");
  const again = encryptPayload(Buffer.from(msg), dev.sub.p256dh, dev.sub.auth);
  assert.notDeepEqual(body, again, "sal e chave efêmera novos a cada aviso");
  assert.throws(() => encryptPayload(Buffer.from("x"), "AAAA", dev.sub.auth), /inscrição inválida/);
}

// ================= 2. VAPID =================
const keys = { ...generateVapidKeys(), subject: "mailto:teste@exemplo.com" };
assert.equal(vapidProblem(keys), null);
assert.match(vapidProblem({ publicKey: keys.publicKey, privateKey: generateVapidKeys().privateKey }), /mesmo par/);
assert.match(vapidProblem({ publicKey: "abc", privateKey: "def" }), /65 bytes/);
{
  const jwt = vapidJwt("https://fcm.googleapis.com", keys, 1_700_000_000);
  const [h, c, sig] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { typ: "JWT", alg: "ES256" });
  const claims = JSON.parse(Buffer.from(c, "base64url"));
  assert.equal(claims.aud, "https://fcm.googleapis.com"); assert.equal(claims.exp, 1_700_000_000 + 43200); assert.equal(claims.sub, "mailto:teste@exemplo.com");
  const pub = fromB64u(keys.publicKey);
  const pubKey = createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: "jwk" });
  assert.equal(verify("sha256", Buffer.from(`${h}.${c}`), { key: pubKey, dsaEncoding: "ieee-p1363" }, fromB64u(sig)), true, "assinatura confere com a chave pública");
  assert.equal(fromB64u(sig).length, 64);
}
// endereços permitidos (nada de SSRF)
for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-par02p.notify.windows.com/w/?token=x"]) assert.equal(isAllowedEndpoint(ok), true, ok);
for (const bad of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/latest", "https://evil.com/fcm.googleapis.com", "https://fcm.googleapis.com.evil.com/x", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "nao-e-url"]) assert.equal(isAllowedEndpoint(bad), false, bad);

// ================= 3. envio (fetch de mentira) =================
{
  const dev = newDevice(); const calls = [];
  const mk = (status) => async (url, init) => { calls.push({ url, init }); return { status }; };
  assert.equal(await sendPush(dev.sub, { a: 1 }, { keys, fetchImpl: mk(201) }), "ok");
  const { url, init } = calls[0];
  assert.equal(url, dev.sub.endpoint); assert.equal(init.method, "POST");
  assert.equal(init.headers["Content-Encoding"], "aes128gcm"); assert.equal(init.headers.TTL, "3600");
  assert.match(init.headers.Authorization, new RegExp(`^vapid t=[\\w-]+\\.[\\w-]+\\.[\\w-]+, k=${keys.publicKey}$`));
  assert.deepEqual(JSON.parse(decrypt(init.body, dev.priv, dev.pub, dev.auth)), { a: 1 }, "o corpo enviado é o aviso cifrado");
  assert.equal(await sendPush(dev.sub, {}, { keys, fetchImpl: mk(410) }), "gone");
  assert.equal(await sendPush(dev.sub, {}, { keys, fetchImpl: mk(404) }), "gone");
  assert.equal(await sendPush(dev.sub, {}, { keys, fetchImpl: mk(500) }), "error");
  assert.equal(await sendPush(dev.sub, {}, { keys, fetchImpl: async () => { throw new Error("rede"); } }), "error");
  const n = calls.length;
  assert.equal(await sendPush({ ...dev.sub, endpoint: "https://evil.example/x" }, {}, { keys, fetchImpl: mk(201) }), "gone");
  assert.equal(calls.length, n, "endereço fora da lista nem é chamado");
}

// ================= 4. níveis =================
const prefs = { dm: "all", groups: { g1: "mentions" }, channels: { c2: "all", c3: "none" } };
assert.equal(levelFor(prefs, { channelId: "c1", groupId: "g1" }), "mentions");
assert.equal(levelFor(prefs, { channelId: "c2", groupId: "g1" }), "all", "canal vale mais que a constelação");
assert.equal(levelFor(prefs, { channelId: "c3", groupId: "g1" }), "none");
assert.equal(levelFor(prefs, { channelId: "c9", groupId: "g9" }), "all");
assert.equal(levelFor({ ...prefs, dm: "none" }, { channelId: "dm:a:b", groupId: null }), "none");
assert.equal(levelFor({ ...prefs, dm: "mentions" }, { channelId: "dm:a:b", groupId: null }), "all", "DM não tem menção");
assert.equal(shouldNotify("all", false), true); assert.equal(shouldNotify("mentions", false), false); assert.equal(shouldNotify("mentions", true), true); assert.equal(shouldNotify("none", true), false);

// ================= 5. banco: grupos, amizades, inscrições =================
const dir = await mkdtemp(path.join(os.tmpdir(), "e20-"));
const db = await initDatabase(dir);
const mkU = (n) => registerUser(db, n, "senha-bem-longa-1");
const [A, B, C, D, E, F, X] = [await mkU("Ana"), await mkU("Beto"), await mkU("Cida"), await mkU("Davi"), await mkU("Eva"), await mkU("Fabio"), await mkU("Xis")];
await db.update((data) => {
  data.groups.push({ id: "g1", name: "Nave", ownerId: A.id, memberIds: [A.id, B.id, C.id, D.id, E.id, F.id], channels: [{ id: "c1", name: "geral" }, { id: "c2", name: "jogos" }], createdAt: 1 });
  data.groups.push({ id: "g2", name: "Outra", ownerId: X.id, memberIds: [X.id], channels: [{ id: "c9", name: "z" }], createdAt: 1 });
  data.friendships.push({ a: A.id, b: B.id, status: "accepted", createdAt: 1 });
});
const dev = newDevice();
const subs = {};
for (const [name, u] of [["B", B], ["C", C], ["D", D], ["E", E]]) {
  const d = newDevice(); d.sub.endpoint = `https://fcm.googleapis.com/fcm/send/${name}`; subs[name] = d;
  assert.equal(await addSubscription(db, u.id, { endpoint: d.sub.endpoint, keys: { p256dh: d.sub.p256dh, auth: d.sub.auth } }, "UA " + name, 1000), null);
}
const sent = [];
const online = new Set([D.id]);
const deps = { db, keys, isOnline: (id) => online.has(id), send: async (target, payload) => { sent.push({ to: target.endpoint.split("/").pop(), payload }); return "ok"; } };
await db.update(() => { C.notify = { dm: "all", groups: { g1: "mentions" }, channels: {} }; E.notify = { dm: "none", groups: {}, channels: { c1: "none" } }; });
const msg = (extra = {}) => ({ channelId: "c1", authorId: A.id, authorName: "Ana", body: "oi, pessoal", sticker: null, attachment: null, mentions: [], ...extra });
const all = [A.id, B.id, C.id, D.id, E.id, F.id];
const names = () => sent.splice(0).map((s) => s.to).sort().join(",");

assert.equal(await pushNewMessage(deps, msg(), all), 1, "devolve quantos avisos saíram");
sent.length = 0;
await pushNewMessage(deps, msg(), all);
assert.equal(names(), "B", "B (todas) sim; C (só menções) não; D online não; E canal=nada não; F sem aparelho; autor não");
await pushNewMessage(deps, msg({ mentions: [{ id: C.id }] }), all);
assert.equal(names(), "B,C", "quem foi mencionado recebe mesmo no nível 'só menções'");
await pushNewMessage(deps, msg({ mentions: [{ id: E.id }] }), all);
assert.equal(names(), "B", "'nada' vale até com menção");
// canal vale mais que a constelação: C quer tudo em c2
await db.update(() => { C.notify.channels = { c2: "all" }; });
await pushNewMessage(deps, msg({ channelId: "c2" }), all);
assert.equal(names(), "B,C,E", "c2: B tudo, C override=todas, E (canal c1=nada, c2 sem regra, constelação padrão)");
// conteúdo do aviso
await pushNewMessage({ ...deps, send: async (t, p) => { sent.push({ to: t.endpoint.split("/").pop(), payload: p }); return "ok"; } }, msg({ body: "", attachment: { kind: "image" } }), [A.id, B.id]);
let p = sent.splice(0)[0].payload;
assert.deepEqual(p, { title: "# geral · Nave", body: "Ana: mandou uma foto", tag: "c1", channelId: "c1" });
await pushNewMessage({ ...deps, send: async (t, pl) => { sent.push({ to: "B", payload: pl }); return "ok"; } }, msg({ body: "x".repeat(300) }), [A.id, B.id]);
p = sent.splice(0)[0].payload; assert.ok(p.body.length <= 6 + 110, "texto longo é cortado"); assert.ok(p.body.endsWith("…"));
// conversa direta: só entre amigos
const dm = (extra = {}) => ({ channelId: `dm:${[A.id, B.id].sort().join(":")}`, authorId: A.id, authorName: "Ana", body: "psiu", mentions: [], ...extra });
await pushNewMessage(deps, dm(), [A.id, B.id]);
p = sent.splice(0); assert.equal(p.length, 1); assert.deepEqual(p[0].payload, { title: "Ana", body: "psiu", tag: dm().channelId, channelId: dm().channelId });
await db.update(() => { B.notify = { dm: "none", groups: {}, channels: {} }; });
await pushNewMessage(deps, dm(), [A.id, B.id]); assert.equal(sent.splice(0).length, 0, "DM em 'nada'");
await db.update(() => { B.notify = undefined; });
await pushNewMessage(deps, { channelId: `dm:${[A.id, C.id].sort().join(":")}`, authorId: A.id, authorName: "Ana", body: "oi", mentions: [] }, [A.id, C.id]);
assert.equal(sent.splice(0).length, 0, "quem não é amigo (solicitação de mensagem) não acorda o celular");
// inscrição morta é apagada
{
  const gone = { ...deps, send: async (t) => (t.endpoint.endsWith("/B") ? "gone" : "ok") };
  assert.equal(db.get().users.find((u) => u.id === B.id).pushSubs.length, 1);
  await pushNewMessage(gone, msg(), [A.id, B.id]);
  assert.equal(db.get().users.find((u) => u.id === B.id).pushSubs.length, 0, "410 = apagada do banco");
}
// falha de rede nunca derruba
assert.equal(await pushNewMessage({ ...deps, send: async () => { throw new Error("boom"); } }, msg(), all), 0);

// ================= 6. inscrições =================
{
  const ok = { endpoint: "https://fcm.googleapis.com/fcm/send/zzz", keys: { p256dh: dev.sub.p256dh, auth: dev.sub.auth } };
  assert.match(await addSubscription(db, F.id, { ...ok, endpoint: "https://evil.example/x" }, "", 1), /não é aceito/);
  assert.match(await addSubscription(db, F.id, { ...ok, keys: { p256dh: "abc", auth: dev.sub.auth } }, "", 1), /inválida/);
  assert.match(await addSubscription(db, F.id, { endpoint: 5 }, "", 1), /não é aceito/);
  assert.equal(await addSubscription(db, F.id, ok, "Chrome", 5), null);
  assert.equal(await addSubscription(db, F.id, ok, "Chrome", 6), null);
  assert.equal(db.get().users.find((u) => u.id === F.id).pushSubs.length, 1, "o mesmo aparelho não duplica");
  // trocou de conta no aparelho: passa para a nova conta
  assert.equal(await addSubscription(db, X.id, ok, "Chrome", 7), null);
  assert.equal(db.get().users.find((u) => u.id === F.id).pushSubs.length, 0); assert.equal(db.get().users.find((u) => u.id === X.id).pushSubs.length, 1);
  for (let i = 0; i < 8; i++) await addSubscription(db, F.id, { endpoint: `https://fcm.googleapis.com/fcm/send/n${i}`, keys: ok.keys }, "", 10 + i);
  assert.equal(db.get().users.find((u) => u.id === F.id).pushSubs.length, MAX_SUBSCRIPTIONS, "limite por pessoa");
  await dropSubscription(db, F.id, "https://fcm.googleapis.com/fcm/send/n7");
  assert.equal(db.get().users.find((u) => u.id === F.id).pushSubs.some((s) => s.endpoint.endsWith("/n7")), false);
}

// ================= 7. preferências (pedido) =================
{
  assert.equal(typeof parsePatch(db, A.id, null), "string");
  assert.match(parsePatch(db, A.id, { dm: "tudo" }), /inválido/);
  assert.match(parsePatch(db, A.id, { groups: { g2: "none" } }), /não faz parte/, "constelação alheia");
  assert.match(parsePatch(db, A.id, { channels: { c9: "none" } }), /não existe ou não é seu/, "canal alheio");
  assert.match(parsePatch(db, A.id, { channels: { c1: "talvez" } }), /inválido/);
  assert.match(parsePatch(db, A.id, { groups: [] }), /inválida/);
  const patch = parsePatch(db, A.id, { dm: "none", groups: { g1: "mentions" }, channels: { c1: "none", c2: null } });
  assert.deepEqual(patch, { dm: "none", groups: { g1: "mentions" }, channels: { c1: "none", c2: null } });
  const next = await applyPatch(db, A.id, patch);
  assert.deepEqual(next, { dm: "none", groups: { g1: "mentions" }, channels: { c1: "none" } });
  const again = await applyPatch(db, A.id, { channels: { c1: null, c2: "all" } });
  assert.deepEqual(again, { dm: "none", groups: { g1: "mentions" }, channels: { c2: "all" } }, "null volta ao padrão e o resto fica");
}
// rotas (o express é de mentira: os handlers rodam direto)
async function call(m, p, req) {
  const route = notificationsRouter.routes.find((r) => r.method === m && r.path === p); assert.ok(route, `${m} ${p}`);
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res); let i = 0;
  return new Promise((resolve, reject) => { res.json = (b) => ((res.body = b), resolve(res), res); const next = (e) => { if (e) return reject(e); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); }; next(); });
}
{
  const auth = { kind: "user", subjectId: A.id, displayName: "Ana" };
  const { setDb } = await import("../.test-build/storage/database.js").catch(() => ({}));
  let r = await call("GET", "/", { auth, body: {} });
  if (r.statusCode === 200) {
    assert.deepEqual(r.body.push, { available: false, publicKey: null, devices: 0, providers: { web: false, fcm: false, apns: false }, deviceCounts: { web: 0, fcm: 0, apns: 0 } }, "sem VAPID: indisponível");
    r = await call("POST", "/push", { auth, body: {}, header: () => "" });
    assert.equal(r.statusCode, 503);
  }
}
configurePush(keys); assert.equal(pushPublicKey(), keys.publicKey);
assert.match(configurePush({ ...keys, publicKey: "x" }), /65 bytes/); assert.equal(pushPublicKey(), keys.publicKey, "chave ruim não derruba a boa");
configurePush(null); assert.equal(pushPublicKey(), null);
console.log("routes20 ok");
