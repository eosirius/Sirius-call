import assert from "node:assert/strict";
import { mkdtemp, readdir, utimes } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { setMessageStore } from "../.test-build/chat/store.js";
import { openFileMessageStore } from "../.test-build/chat/storeFile.js";
import { openFileMediaStore, setMediaStore } from "../.test-build/chat/mediaStore.js";
import { detectMedia, readMediaLimits, formatMb, parseDimension } from "../.test-build/chat/media.js";
import { parseSticker, validateStickers, FREE_STICKERS, RARE_STICKERS, rareStickerOverview } from "../.test-build/chat/stickers.js";
import { readFileSync, existsSync } from "node:fs";
import { ACHIEVEMENTS } from "../.test-build/profile/achievements.js";
import { createGroup } from "../.test-build/groups/groups.js";
import { createInvite, joinWithInvite } from "../.test-build/groups/invites.js";
import { sendRequest, acceptRequest } from "../.test-build/friends/friends.js";
import { dmChannelId, dmState } from "../.test-build/friends/dm.js";
import { chatRouter } from "../.test-build/routes/chat.js";
import { chatMediaRouter, parseRange } from "../.test-build/routes/chatMedia.js";
import { stickersRouter } from "../.test-build/routes/stickers.js";

// Limites pequenos para o teste: foto 1 MB, vídeo 2 MB, total 3 MB (CHAT_*_MB vêm do ambiente, definidos ao rodar).
const dir = await mkdtemp(path.join(os.tmpdir(), "e14r-"));
const db = await initDatabase(dir);
const ms = await openFileMessageStore(dir); setMessageStore(ms);
const media = await openFileMediaStore(dir); setMediaStore(media);
const MB = 1024 * 1024;

async function call(router, method, p, req) {
  const route = router.routes.find((r) => r.method === method && r.path === p); assert.ok(route, `${method} ${p} existe`);
  const res = { statusCode: 200, body: undefined, headers: {}, raw: undefined };
  res.status = (c) => ((res.statusCode = c), res); res.set = (h) => (Object.assign(res.headers, h), res);
  let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    res.end = (b) => ((res.raw = b), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const h = route.handlers[i++]; if (!h) return resolve(res); Promise.resolve(h(req, res, next)).catch(reject); };
    next();
  });
}
const authOf = (u) => ({ kind: "user", subjectId: u.id, displayName: u.username, token: "t" });
const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n - 4, 7)]);
const mp4 = (n) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), Buffer.alloc(n - 12, 1)]);
const upload = (user, channelId, body, extra = {}) => call(chatRouter, "POST", "/:channelId/media", { auth: authOf(user), params: { channelId }, headers: { "content-length": String(body.length), ...(extra.headers ?? {}) }, query: extra.query ?? {}, body });
const sendJson = (user, channelId, body) => call(chatRouter, "POST", "/:channelId/messages", { auth: authOf(user), params: { channelId }, body });

// ---- 1. detecção e limites ----
assert.deepEqual(detectMedia(jpeg(100)), { kind: "image", mime: "image/jpeg" });
assert.deepEqual(detectMedia(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)])), { kind: "image", mime: "image/png" });
assert.deepEqual(detectMedia(Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(20)])), { kind: "image", mime: "image/gif" });
assert.deepEqual(detectMedia(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(8)])), { kind: "image", mime: "image/webp" });
assert.deepEqual(detectMedia(mp4(64)), { kind: "video", mime: "video/mp4" });
assert.equal(detectMedia(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(20)])), null, "HEIC não é vídeo");
assert.equal(detectMedia(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), null, "SVG nunca");
assert.equal(detectMedia(Buffer.from("<!doctype html><script>x</script>")), null);
assert.deepEqual(detectMedia(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("B\x82\x84webmxxxxxxxxxxxxxxxx", "latin1")])), { kind: "video", mime: "video/webm" });
assert.equal(detectMedia(Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("matroskaxxxxxxxxxxxxxxxx")])), null, "mkv não toca");
const def = readMediaLimits({});
assert.equal(def.imageMaxBytes, 8 * MB); assert.equal(def.videoMaxBytes, 25 * MB); assert.equal(def.totalMaxBytes, 300 * MB); assert.equal(def.retentionMs, 30 * 86_400_000);
const custom = readMediaLimits({ CHAT_IMAGE_MAX_MB: "2,5", CHAT_VIDEO_MAX_MB: "50", CHAT_MEDIA_TOTAL_MB: "abc", CHAT_MEDIA_RETENTION_DAYS: "0" });
assert.equal(custom.imageMaxBytes, 2.5 * MB); assert.equal(custom.videoMaxBytes, 50 * MB); assert.equal(custom.totalMaxBytes, 300 * MB, "valor inválido volta ao padrão"); assert.equal(custom.retentionMs, 0);
assert.equal(formatMb(8 * MB), "8 MB"); assert.equal(formatMb(1.5 * MB), "1,5 MB");
assert.equal(parseDimension("640"), 640); assert.equal(parseDimension("0"), undefined); assert.equal(parseDimension("abc"), undefined);
assert.deepEqual(parseRange("bytes=0-9", 100), { start: 0, end: 9 }); assert.deepEqual(parseRange("bytes=90-", 100), { start: 90, end: 99 });
assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 }); assert.equal(parseRange("bytes=100-", 100), "invalid"); assert.equal(parseRange(undefined, 100), null);

// ---- 2. grupo, membros e uploads ----
const ana = await registerUser(db, "Ana", "senha-bem-longa-1"); const bia = await registerUser(db, "Bia", "senha-bem-longa-1");
const cadu = await registerUser(db, "Cadu", "senha-bem-longa-1"); const duda = await registerUser(db, "Duda", "senha-bem-longa-1");
const users = db.get().users; const A = users.find((u) => u.username === "Ana"), B = users.find((u) => u.username === "Bia"), C = users.find((u) => u.username === "Cadu"), D = users.find((u) => u.username === "Duda");
void ana; void bia; void cadu; void duda;
const g = (await createGroup(db, A.id, "Sirius")).value; const ch = g.channels[0].id;
const inv = await createInvite(db, g.id, A.id); void inv;
for (const u of [B, C]) { const code = db.get().groups.find((x) => x.id === g.id); void code; }
// membros entram direto pelo registro (o teste não precisa do fluxo de convite)
await db.update((d) => { const gr = d.groups.find((x) => x.id === g.id); gr.memberIds.push(B.id, C.id); gr.memberInfo[B.id] = { joinedAt: 1, via: "invite" }; gr.memberInfo[C.id] = { joinedAt: 1, via: "invite" }; });

let r = await upload(A, ch, jpeg(100 * 1024), { query: { w: "640", h: "480" }, headers: { "x-caption": encodeURIComponent("Olha só ✨") } });
assert.equal(r.statusCode, 201, JSON.stringify(r.body));
const m1 = r.body.message;
assert.equal(m1.attachment.kind, "image"); assert.equal(m1.attachment.mime, "image/jpeg"); assert.equal(m1.attachment.size, 100 * 1024);
assert.equal(m1.attachment.width, 640); assert.equal(m1.body, "Olha só ✨"); assert.equal(m1.sticker, null);
// download público, com cabeçalhos seguros
r = await call(chatMediaRouter, "GET", "/:key", { params: { key: m1.attachment.key }, headers: {}, ip: "9.9.9.9" });
assert.equal(r.statusCode, 200); assert.equal(r.headers["Content-Type"], "image/jpeg"); assert.equal(r.headers["X-Content-Type-Options"], "nosniff"); assert.equal(r.raw.length, 100 * 1024);
assert.match(r.headers["Content-Security-Policy"], /default-src 'none'/);
// trecho (Range) de vídeo
r = await upload(B, ch, mp4(300 * 1024));
assert.equal(r.statusCode, 201); const v1 = r.body.message; assert.equal(v1.attachment.kind, "video"); assert.equal(v1.attachment.mime, "video/mp4"); assert.equal(v1.body, "");
r = await call(chatMediaRouter, "GET", "/:key", { params: { key: v1.attachment.key }, headers: { range: "bytes=4-11" }, ip: "9.9.9.9" });
assert.equal(r.statusCode, 206); assert.equal(r.raw.toString("latin1"), "ftypisom"); assert.equal(r.headers["Content-Range"], `bytes 4-11/${300 * 1024}`);
r = await call(chatMediaRouter, "GET", "/:key", { params: { key: v1.attachment.key }, headers: { range: "bytes=999999999-" }, ip: "9.9.9.9" });
assert.equal(r.statusCode, 416);
r = await call(chatMediaRouter, "GET", "/:key", { params: { key: "0".repeat(32) }, headers: {}, ip: "9.9.9.9" });
assert.equal(r.statusCode, 404);
r = await call(chatMediaRouter, "GET", "/:key", { params: { key: "../../etc/passwd" }, headers: {}, ip: "9.9.9.9" });
assert.equal(r.statusCode, 404);

// limites de tamanho, com mensagem clara
r = await upload(C, ch, jpeg(1.5 * MB));
assert.equal(r.statusCode, 413); assert.equal(r.body.error, "A foto tem 1,5 MB e o limite é 1 MB.");
r = await upload(C, ch, mp4(2.5 * MB));
assert.equal(r.statusCode, 413); assert.equal(r.body.error, "O arquivo tem 2,5 MB e passa do limite (fotos até 1 MB, vídeos até 2 MB).", "tamanho declarado já barra");
r = await call(chatRouter, "POST", "/:channelId/media", { auth: authOf(C), params: { channelId: ch }, headers: {}, query: {}, body: mp4(2.2 * MB) });
assert.equal(r.statusCode, 413); assert.equal(r.body.error, "O vídeo tem 2,2 MB e o limite é 2 MB.");
r = await upload(C, ch, Buffer.from("isto não é uma foto, é só texto comprido o bastante"));
assert.equal(r.statusCode, 415); assert.match(r.body.error, /Formato não aceito/);
r = await upload(C, ch, Buffer.alloc(0));
assert.equal(r.statusCode, 400);
r = await upload(D, ch, jpeg(1000));
assert.equal(r.statusCode, 404, "quem não é do grupo não envia");
// legenda grande demais: erro e nada sobra guardado
const before = (await readdir(path.join(dir, "chat-media"))).length;
r = await upload(C, ch, jpeg(1000), { headers: { "x-caption": encodeURIComponent("a".repeat(2500)) } });
assert.equal(r.statusCode, 400); assert.equal((await readdir(path.join(dir, "chat-media"))).length, before, "mídia da mensagem recusada é apagada");

// cota total: 3 MB (já usados ~0,4 MB)
r = await upload(B, ch, mp4(1.9 * MB)); assert.equal(r.statusCode, 201);
r = await upload(B, ch, mp4(1.9 * MB)); assert.equal(r.statusCode, 507); assert.match(r.body.error, /cheio/);

// apagar a mensagem apaga a mídia; moderador (dono) apaga a de outra pessoa
r = await call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: authOf(B), params: { channelId: ch, id: String(v1.id) } });
assert.equal(r.statusCode, 200);
assert.equal(await media.info(v1.attachment.key), null, "o vídeo saiu do armazenamento");
r = await call(chatRouter, "DELETE", "/:channelId/messages/:id", { auth: authOf(A), params: { channelId: ch, id: String(m1.id) } });
assert.equal(r.statusCode, 200); assert.equal(await media.info(m1.attachment.key), null);
// o histórico traz o anexo e a figurinha
r = await call(chatRouter, "GET", "/:channelId/messages", { auth: authOf(A), params: { channelId: ch }, query: {} });
assert.equal(r.statusCode, 200); assert.ok(r.body.messages.every((m) => "attachment" in m && "sticker" in m));

// ---- 3. figurinhas ----
assert.deepEqual(validateStickers(), []);
assert.equal(FREE_STICKERS.length, 39); assert.equal(new Set(FREE_STICKERS).size, 39);
assert.equal(RARE_STICKERS.length, ACHIEVEMENTS.length + 1);
assert.deepEqual(parseSticker("s:oi"), { kind: "free", name: "oi" }); assert.equal(parseSticker("s:altair-bravo")?.kind, "free");
assert.equal(parseSticker("s:nada"), null); assert.equal(parseSticker("s:oi.x"), null); assert.equal(parseSticker("s:"), null);
// ids do pacote antigo (bonecos) já não se enviam
assert.equal(parseSticker("s:rigel.oi"), null); assert.equal(parseSticker("s:campeao.foguete"), null); assert.equal(parseSticker("s:escura.haha"), null);
// o nome de uma rara não vale como livre (e vice-versa)
assert.equal(parseSticker("s:vega-paz"), null); assert.equal(parseSticker("r:oi"), null);
// o client tem a mesma lista (livres, raras e as imagens)
{
  const cat = readFileSync(new URL("../../client/src/lib/stickers/catalog.ts", import.meta.url), "utf8");
  const clientFree = [...cat.matchAll(/free\("([a-z0-9-]+)",/g)].map((m) => m[1]);
  assert.deepEqual([...clientFree].sort(), [...FREE_STICKERS].sort(), "livres: client e servidor iguais");
  const clientRare = [...cat.matchAll(/id: "r:([a-z0-9-]+)", image: "([a-z0-9-]+)"/g)];
  assert.deepEqual(clientRare.map((m) => m[1]).sort(), RARE_STICKERS.map((r) => r.id).sort(), "raras: client e servidor iguais");
  for (const name of [...clientFree, ...clientRare.map((m) => m[2])]) assert.ok(existsSync(new URL(`../../client/src/assets/stickers/${name}.webp`, import.meta.url)), `falta a imagem ${name}`);
  const imgs = readFileSync(new URL("../../client/src/lib/stickers/images.ts", import.meta.url), "utf8");
  for (const name of [...clientFree, ...clientRare.map((m) => m[2])]) assert.ok(imgs.includes(`"${name}":`), `images.ts sem ${name}`);
}
assert.equal(parseSticker("r:voz-1h")?.kind, "rare"); assert.equal(parseSticker("r:nao-existe"), null); assert.equal(parseSticker(42), null); assert.equal(parseSticker("x:oi"), null);

r = await sendJson(A, ch, { sticker: "s:oi" });
assert.equal(r.statusCode, 201); assert.equal(r.body.message.sticker, "s:oi"); assert.equal(r.body.message.body, ""); assert.equal(r.body.message.attachment, null);
r = await sendJson(A, ch, { sticker: "s:rigel.oi" }); assert.equal(r.statusCode, 400, "id do pacote antigo"); assert.equal(r.body.error, "Figurinha desconhecida.");
r = await sendJson(A, ch, { sticker: "r:voz-1h" });
assert.equal(r.statusCode, 403); assert.match(r.body.error, /Primeira Conversa/);
r = await sendJson(A, ch, { sticker: "r:constelacao-completa" });
assert.equal(r.statusCode, 403);
// ganha a conquista (como o servidor faria ao medir o uso) e a figurinha abre
await db.update((d) => { const u = d.users.find((x) => x.id === A.id); u.achievements = { ...(u.achievements ?? {}), "voz-1h": Date.now() }; });
r = await sendJson(A, ch, { sticker: "r:voz-1h" }); assert.equal(r.statusCode, 201, JSON.stringify(r.body)); assert.equal(r.body.message.sticker, "r:voz-1h");
r = await sendJson(B, ch, { sticker: "r:voz-1h" }); assert.equal(r.statusCode, 403, "a conquista é de cada pessoa");
// "constelação completa" exige todas as de uso
await db.update((d) => { const u = d.users.find((x) => x.id === A.id); for (const a of ACHIEVEMENTS.filter((x) => x.group === "uso")) u.achievements[a.id] = Date.now(); });
r = await sendJson(A, ch, { sticker: "r:constelacao-completa" }); assert.equal(r.statusCode, 201);
// texto continua igual
r = await sendJson(A, ch, { body: "  oi!  " }); assert.equal(r.statusCode, 201); assert.equal(r.body.message.body, "oi!");
r = await sendJson(A, ch, { body: "   " }); assert.equal(r.statusCode, 400);

// visão geral das raras
r = await call(stickersRouter, "GET", "/", { auth: authOf(B) });
assert.equal(r.statusCode, 200); assert.equal(r.body.rare.length, RARE_STICKERS.length); assert.ok(r.body.rare.every((x) => x.unlocked === false));
const first = r.body.rare.find((x) => x.id === "voz-1h"); assert.equal(first.requires[0].name, "Primeira Conversa"); assert.equal(first.requires[0].target, 3600);
const mine = rareStickerOverview(db.get().users.find((u) => u.id === A.id));
assert.ok(mine.find((x) => x.id === "voz-1h").unlocked); assert.ok(mine.find((x) => x.id === "constelacao-completa").unlocked);
assert.equal(mine.find((x) => x.id === "reveillon-2026").unlocked, false);

// ---- 4. conversa direta: prévia da lista ----
await sendRequest(db, A.id, B.id); await acceptRequest(db, B.id, A.id);
const dm = dmChannelId(A.id, B.id);
r = await upload(A, dm, jpeg(5000)); assert.equal(r.statusCode, 201, JSON.stringify(r.body));
assert.equal(dmState(db, dm).lastBody, "Foto");
r = await sendJson(B, dm, { sticker: "s:kkkk" }); assert.equal(r.statusCode, 201); assert.equal(dmState(db, dm).lastBody, "Figurinha");
r = await upload(B, dm, mp4(5000), { headers: { "x-caption": encodeURIComponent("meu vídeo") } }); assert.equal(dmState(db, dm).lastBody, "meu vídeo");
r = await upload(C, dm, jpeg(5000)); assert.equal(r.statusCode, 404, "estranho não manda na DM");

// ---- 5. faxina: sem mensagem, passou da hora; com prazo de guarda ----
const keep = (await ms.attachmentKeys());
assert.ok(keep.size >= 3);
const orphan = await media.save(jpeg(2000), "image/jpeg");
const file = path.join(dir, "chat-media", `${orphan}.bin`);
const recent = await media.sweep(keep, { unusedOlderThanMs: 3_600_000, retentionMs: 0 });
assert.equal(recent, 0, "órfão recente (envio em andamento) não é apagado");
const old = new Date(Date.now() - 2 * 3_600_000); await utimes(file, old, old);
assert.equal(await media.sweep(keep, { unusedOlderThanMs: 3_600_000, retentionMs: 0 }), 1); assert.equal(await media.info(orphan), null);
const usedKey = [...keep][0]; const usedFile = path.join(dir, "chat-media", `${usedKey}.bin`);
const longAgo = new Date(Date.now() - 40 * 86_400_000); await utimes(usedFile, longAgo, longAgo);
assert.equal(await media.sweep(keep, { unusedOlderThanMs: 3_600_000, retentionMs: 30 * 86_400_000 }), 1, "passou do prazo de guarda");
assert.equal(await media.info(usedKey), null);
r = await call(chatMediaRouter, "GET", "/:key", { params: { key: usedKey }, headers: {}, ip: "9.9.9.9" }); assert.equal(r.statusCode, 404);
// a mensagem continua no histórico (o app mostra "mídia expirada")
const all = [];
for (const c of [ch, dm]) all.push(...(await call(chatRouter, "GET", "/:channelId/messages", { auth: authOf(A), params: { channelId: c }, query: {} })).body.messages);
assert.ok(all.some((m) => m.attachment?.key === usedKey));
void joinWithInvite;
console.log("routes14 OK");
