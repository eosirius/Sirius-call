// Link da mensagem (client/src/lib/chat/messageLink.ts) e a ligação no chat.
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

const { buildMessageLink, readMessageLink, stripMessageLink } = await load("lib/chat/messageLink.ts");

// monta
assert.equal(buildMessageLink("https://sirius.test/", "ch:abc", 42), "https://sirius.test/?canal=ch%3Aabc&msg=42");
assert.equal(buildMessageLink("https://sirius.test/app?x=1#h", "ch:abc", 7), "https://sirius.test/app?canal=ch%3Aabc&msg=7", "descarta query e hash velhos");
// ida e volta, inclusive DM e ids com caracteres estranhos
for (const ch of ["ch:abc", "dm:u1:u2", "ch:a&b=c d", "ç#?"]) {
  const link = new URL(buildMessageLink("https://sirius.test/", ch, 123456));
  assert.deepEqual(readMessageLink(link.search), { channelId: ch, messageId: 123456 }, ch);
}
// lê
assert.deepEqual(readMessageLink("?canal=ch:x"), { channelId: "ch:x", messageId: null }, "só canal (aviso de push) continua valendo");
assert.equal(readMessageLink(""), null);
assert.equal(readMessageLink("?msg=3"), null, "msg sem canal não abre nada");
assert.equal(readMessageLink("?canal="), null);
for (const bad of ["abc", "-4", "0", "1.5", "1e3", "", "9999999999999999999", "0x10", " 5"]) {
  assert.equal(readMessageLink(`?canal=c&msg=${encodeURIComponent(bad)}`).messageId, null, `msg inválido: ${bad}`);
}
assert.equal(readMessageLink("?canal=c&msg=00012").messageId, 12);
// limpa a barra de endereço
assert.equal(stripMessageLink("?canal=a&msg=3&convite=XYZ"), "?convite=XYZ", "não perde o convite");
assert.equal(stripMessageLink("?canal=a&msg=3"), "");
assert.equal(stripMessageLink(""), "");

// ligação na tela
const src = (f) => readFile(new URL(f, CLIENT), "utf8");
const provider = await src("components/ChatProvider.tsx");
assert.ok(provider.includes("store.requestJump(fromUrl.channelId, fromUrl.messageId)"), "o link manda rolar até a mensagem");
assert.ok(provider.includes("stripMessageLink(window.location.search)"), "limpa a URL depois");
assert.ok(/\}, \[store\]\);\s*\n\s*\n\s*\/\/ App Android com aviso ligado/.test(provider), "o efeito depende do store");
const panel = await src("components/chat/ChatPanel.tsx");
assert.ok(panel.includes("onCopyLink={threadId ? undefined"), "resposta de tópico não tem link");
assert.ok(panel.includes("Copiar link da mensagem"));
console.log("routes52 ok");
