// Autocompletar emoji ao digitar ":palavra" (client/src/lib/emoji/shortcode.ts, EmojiSuggest.tsx, ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const joined = (await Promise.all(["lib/emoji/data.ts", "lib/emoji/shortcode.ts"].map(read))).map((s) => s.replace(/^import .*$/gm, "")).join("\n");
const js = ts.transpileModule(joined, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

// ---- shortcodeAt
assert.deepEqual(m.shortcodeAt(":pizza", 6), { start: 0, query: "pizza" });
assert.deepEqual(m.shortcodeAt("quero :pizza", 12), { start: 6, query: "pizza" });
assert.deepEqual(m.shortcodeAt("quero :pizza e mais", 12), { start: 6, query: "pizza" }, "só vale o que está antes do cursor");
assert.equal(m.shortcodeAt("quero :pizza", 7), null, "cursor logo depois do ':' ainda sem palavra");
assert.equal(m.shortcodeAt("quero :p", 8), null, "uma letra só é pouco");
assert.deepEqual(m.shortcodeAt("quero :pi", 9), { start: 6, query: "pi" }, "duas letras já valem");
assert.equal(m.shortcodeAt("às 10:30", 8), null, "hora não é emoji");
assert.equal(m.shortcodeAt("https://site", 12), null, "link não é emoji");
assert.equal(m.shortcodeAt("a:pizza", 7), null, "o ':' precisa vir depois de espaço");
assert.equal(m.shortcodeAt("quero :pizza ", 13), null, "espaço depois da palavra encerra");
assert.equal(m.shortcodeAt("quero :pizza!", 13), null, "pontuação encerra");
assert.deepEqual(m.shortcodeAt("oi\n:coracao", 11), { start: 3, query: "coracao" }, "depois de quebra de linha");
assert.deepEqual(m.shortcodeAt(":coração", 8), { start: 0, query: "coração" }, "letras acentuadas");
assert.equal(m.shortcodeAt(":" + "a".repeat(21), 22), null, "palavra comprida demais");
assert.deepEqual(m.shortcodeAt(":" + "a".repeat(20), 21), { start: 0, query: "a".repeat(20) });
assert.equal(m.shortcodeAt("::pizza", 7), null, "dois ':' seguidos");

// ---- suggestEmojis
const pizza = m.suggestEmojis("pizza");
assert.ok(pizza.includes("🍕"), "pizza: " + pizza.join(""));
assert.ok(m.suggestEmojis("coracao").includes("❤️"), "sem acento");
assert.ok(m.suggestEmojis("CORAÇÃO").includes("❤️"), "com acento e maiúsculas");
assert.ok(m.suggestEmojis("feliz")[0], "feliz acha algo");
assert.deepEqual(m.suggestEmojis("x"), [], "curto demais");
assert.deepEqual(m.suggestEmojis(""), []);
assert.deepEqual(m.suggestEmojis("zzzzqqq"), [], "nada encontrado");
assert.ok(m.suggestEmojis("coracao").length <= 6, "máximo de 6");
assert.equal(m.suggestEmojis("coracao", 2).length, 2, "limite pedido");
assert.deepEqual(m.suggestEmojis("coracao", 0), []);
assert.deepEqual(m.suggestEmojis("coracao", -4), []);
assert.equal(new Set(m.suggestEmojis("cora", 50)).size, m.suggestEmojis("cora", 50).length, "sem repetidos");
// Ranking: o nome principal primeiro (❤️ antes de 😍, que só tem "coração" no meio das palavras)
assert.equal(m.suggestEmojis("coracao")[0], "❤️");
assert.ok(m.suggestEmojis("coracao", 50).indexOf("😍") > m.suggestEmojis("coracao", 50).indexOf("❤️"), "primeira palavra antes de palavra qualquer");
assert.equal(m.suggestEmojis("gato")[0], "🐱");
// "contém" ainda acha: "orac" está no meio de "coracao"
assert.ok(m.suggestEmojis("orac", 50).includes("❤️"), "só contém");
assert.ok(m.suggestEmojis("orac", 50).length > 0);
// _ vale como espaço: "olhos_de" não quebra
assert.ok(m.suggestEmojis("tchau_oi").includes("👋"), "':tchau_oi' acha 👋 ('tchau oi aceno')");
// Ordem em três níveis, conferida contra uma conta independente
const all = m.EMOJI_CATEGORIES.flatMap((c) => c.entries);
const tier = (e, q) => { const w = e.keywords.split(" "); return w[0].startsWith(q) ? 0 : w.some((x) => x.startsWith(q)) ? 1 : e.keywords.includes(q) ? 2 : 3; };
for (const q of ["oi", "cora", "mao", "ca", "bola"]) {
  const expected = [...new Set(all.map((e, i) => ({ e, i, t: tier(e, q) })).filter((x) => x.t < 3).sort((a, b) => a.t - b.t || a.i - b.i).map((x) => x.e.emoji))].slice(0, 40);
  assert.deepEqual(m.suggestEmojis(q, 40), expected, q);
}

// ---- applyShortcode
assert.deepEqual(m.applyShortcode(":pizza", 6, "🍕"), { text: "🍕 ", caret: 3 }, "o emoji ocupa 2 unidades");
assert.deepEqual(m.applyShortcode("quero :pizza", 12, "🍕"), { text: "quero 🍕 ", caret: 9 });
assert.deepEqual(m.applyShortcode("quero :pizza hoje", 12, "🍕"), { text: "quero 🍕  hoje", caret: 9 }, "o resto do texto continua depois do cursor");
assert.equal(m.applyShortcode("quero pizza", 11, "🍕"), null, "sem shortcode, nada muda");

// ---- ligação no ChatPanel
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /const shortcode = staged \|\| mentionList\.length > 0 \|\| commandList\.length > 0 \|\| emojiDismissed === `\$\{caret\}:\$\{draft\}` \? null : shortcodeAt\(draft, caret\)/, "só quando não há menção, comando nem foto aberta, e se não foi dispensado");
assert.match(panel, /emojiList\.length > 0 && !e\.nativeEvent\.isComposing/, "não rouba o Enter durante a composição");
assert.match(panel, /pickEmoji\(emojiList\[emojiActive\]\)/);
assert.match(panel, /setEmojiDismissed\(`\$\{caret\}:\$\{draft\}`\)/, "Esc dispensa");
assert.match(panel, /emojiList\.length > 0 \? "emoji-list"/);
assert.match(panel, /opensLastEdit\(e\.nativeEvent, draft, mentionList\.length > 0 \|\| commandList\.length > 0 \|\| emojiList\.length > 0\)/, "↑ com a lista aberta escolhe, não edita");
const box = await read("components/chat/EmojiSuggest.tsx");
assert.match(box, /onMouseDown/);
assert.match(box, /id="emoji-list"/);
assert.match(box, /role="listbox"/);

console.log("routes82 ok");
