// Formatação de texto do chat: client/src/lib/chat/richText.ts (negrito, itálico, riscado, spoiler) sem quebrar links, menções e código.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
async function load(rel, strip = true) {
  let src = await readFile(new URL(rel, CLIENT), "utf8");
  if (strip) src = src.replace(/^import .*$/gm, "");
  const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
}
const lk = await load("lib/chat/linkify.ts");
globalThis.linkify = lk.linkify;
const { richParts, emphasize } = await load("lib/chat/richText.ts");

// resumo legível: [texto|estilos]
const show = (parts) => parts.map((p) => (p.kind === "text" ? `${p.text}${p.styles ? `|${p.styles.join("+")}` : ""}` : `<${p.kind}:${p.text ?? p.code}>`)).join("¦");
const E = (t) => show(emphasize(t));

// ---- o básico
assert.equal(E("oi **tudo** bem"), "oi ¦tudo|bold¦ bem");
assert.equal(E("oi *tudo* bem"), "oi ¦tudo|italic¦ bem");
assert.equal(E("oi _tudo_ bem"), "oi ¦tudo|italic¦ bem");
assert.equal(E("oi ~~tudo~~ bem"), "oi ¦tudo|strike¦ bem");
assert.equal(E("oi ||tudo|| bem"), "oi ¦tudo|spoiler¦ bem");
assert.equal(E("***uau***"), "uau|bold+italic");
assert.equal(E("**negrito com *itálico* dentro**"), "negrito com |bold¦itálico|bold+italic¦ dentro|bold");
assert.equal(E("*itálico com **negrito** dentro*"), "itálico com |italic¦negrito|italic+bold¦ dentro|italic");
assert.equal(E("~~**riscado e negrito**~~"), "riscado e negrito|strike+bold");
assert.equal(E("||spoiler *com* itálico||"), "spoiler |spoiler¦com|spoiler+italic¦ itálico|spoiler");
assert.equal(E("**a** e **b**"), "a|bold¦ e ¦b|bold");
assert.equal(E("sem nada"), "sem nada");
assert.equal(E(""), "");

// ---- muitos trechos formatados na mesma mensagem (o limite de aninhamento não vale para trechos em sequência)
assert.equal(emphasize("**a** ".repeat(30)).filter((p) => p.styles?.[0] === "bold").length, 30);
assert.equal(emphasize("*a* _b_ ~~c~~ ||d|| **e** ***f*** *g* _h_").filter((p) => p.styles).length, 8);

// ---- o que NÃO é formatação
assert.equal(E("2 * 3 * 4 = 24"), "2 * 3 * 4 = 24", "conta com asterisco");
assert.equal(E("snake_case_nome e outra_coisa_aqui"), "snake_case_nome e outra_coisa_aqui", "underscore no meio da palavra");
assert.equal(E("**"), "**"); assert.equal(E("****"), "****"); assert.equal(E("** **"), "** **", "só espaço dentro");
assert.equal(E("** negrito**"), "** negrito**", "espaço depois de abrir");
assert.equal(E("**negrito **"), "**negrito **", "espaço antes de fechar");
assert.equal(E("*"), "*"); assert.equal(E("a * b"), "a * b");
assert.equal(E("**sem fechar"), "**sem fechar");
assert.equal(E("sem abrir**"), "sem abrir**");
assert.equal(E("~~ ~~"), "~~ ~~"); assert.equal(E("|| ||"), "|| ||");
assert.equal(E("a | b || c"), "a | b || c", "barras soltas");
assert.equal(E("_ _"), "_ _");
assert.equal(E("||a ||"), "||a ||", "espaço antes de fechar o spoiler");
assert.equal(E("**y* z"), "**y* z", "abre com dois e fecha com um: não vira itálico");
assert.equal(E("__duplo__"), "__duplo__", "sublinhado do Discord não existe aqui");
assert.equal(E("*\n*"), "*\n*");

// ---- escape com barra
assert.equal(E("\\*não\\*"), "*não*", "a barra desliga e some");
assert.equal(E("\\**não**"), "**não**", "escapar o primeiro asterisco deixa o resto como texto");
assert.equal(E("\\\\"), "\\", "barra dupla vira uma");
assert.equal(E("\\\\\\\\"), "\\\\", "duas barras duplas viram duas");
assert.equal(E("c:\\pasta\\arquivo"), "c:\\pasta\\arquivo", "barra comum fica");
assert.equal(E("\\~~x~~"), "~~x~~");
assert.equal(E("\\||x||"), "||x||");
assert.equal(E("\\_x_"), "_x_");

// ---- a formatação vale dentro de uma linha só (o marcador não atravessa a quebra de linha)
assert.equal(E("**linha 1\nlinha 2**"), "**linha 1\nlinha 2**");
assert.equal(E("**a**\n**b**"), "a|bold¦\n¦b|bold", "cada linha pode ter a sua");

// ---- limites
const big = "*a* ".repeat(2000); // 8000 caracteres: sem formatação
assert.equal(emphasize(big).length, 1); assert.equal(emphasize(big)[0].styles, undefined);
const deep = "*a **b ~~c ||d **e** ||~~**f*"; // aninhado: nunca estoura nem fica infinito
assert.ok(emphasize(deep).length >= 1);
const t0 = Date.now();
emphasize("*".repeat(3999)); emphasize("**a".repeat(1300)); emphasize("_a ".repeat(1300)); emphasize("||".repeat(1999)); emphasize("~~ ".repeat(1300));
assert.ok(Date.now() - t0 < 2000, `texto malicioso não pode travar (${Date.now() - t0} ms)`);

// ---- com links, menções e código
const me = [{ id: "u1", name: "Mara" }];
let parts = richParts("veja **https://exemplo.com/a_b_c** agora", me);
assert.ok(parts.some((p) => p.kind === "link" && p.href.startsWith("https://exemplo.com/a_b_c")), "o link continua link");
parts = richParts("https://exemplo.com/a_b_c_d e _itálico_", me);
assert.equal(parts.filter((p) => p.kind === "link").length, 1); assert.ok(parts.some((p) => p.kind === "text" && p.styles?.[0] === "italic" && p.text === "itálico"));
parts = richParts("**oi** @Mara e *você*", me);
assert.deepEqual(parts.map((p) => p.kind), ["text", "text", "mention", "text", "text"]);
assert.equal(parts[0].styles[0], "bold"); assert.equal(parts[4].styles[0], "italic");
parts = richParts("`**não é negrito**` e **é**", me);
assert.equal(parts[0].kind, "code"); assert.equal(parts[0].text, "**não é negrito**"); assert.ok(parts.some((p) => p.styles?.includes("bold") && p.text === "é"));
parts = richParts("```\n**código**\n```", me); assert.equal(parts.length, 1); assert.equal(parts[0].kind, "block"); assert.equal(parts[0].code, "**código**");
// o texto original nunca perde caracteres úteis: juntar os pedaços de texto devolve o que a pessoa escreveu sem os marcadores
const plainOf = (t) => richParts(t, me).map((p) => (p.text ?? p.code ?? "")).join("");
assert.equal(plainOf("a **b** *c* ~~d~~ ||e|| _f_ g"), "a b c d e f g");
assert.equal(plainOf("nenhum marcador aqui"), "nenhum marcador aqui");
// HTML continua sendo só texto
parts = richParts("**<img src=x onerror=alert(1)>**");
assert.equal(parts[0].text, "<img src=x onerror=alert(1)>"); assert.equal(parts[0].kind, "text");

// ---- citação ("> texto")
const Q = (t) => richParts(t, me).map((p) => (p.kind === "quote" ? `[${p.parts.map((x) => x.text ?? "").join("")}]` : p.kind === "text" ? p.text : `<${p.kind}>`)).join("");
assert.equal(Q("> oi"), "[oi]");
assert.equal(Q(">oi"), ">oi", "sem espaço não é citação");
assert.equal(Q("a > b"), "a > b", "só no começo da linha");
assert.equal(Q("> a\n> b\n> c"), "[a\nb\nc]", "linhas seguidas são uma citação só");
assert.equal(Q("> a\ntexto\n> b"), "[a]texto[b]", "texto no meio separa as citações, sem linha em branco");
assert.equal(Q("antes\n> citado\ndepois"), "antes[citado]depois");
assert.equal(Q("> a\n\n> b"), "[a][b]", "a linha vazia entre citações só separa uma da outra");
assert.equal(Q("> "), "> ", "citação vazia fica como texto"); assert.equal(Q(">"), ">");
assert.equal(Q("> > aninhada"), "[> aninhada]", "citação dentro de citação fica literal");
assert.equal(Q("> a\r\n> b"), "[a\nb]", "fim de linha do Windows");
assert.equal(Q("  > com espaço antes"), "  > com espaço antes", "recuo não vale");
{
  const quoted = richParts("> **forte** e `x` e @Mara https://a.bc/d", me);
  assert.equal(quoted.length, 1); assert.equal(quoted[0].kind, "quote");
  const kinds = quoted[0].parts.map((x) => x.kind);
  assert.ok(kinds.includes("code") && kinds.includes("mention") && kinds.includes("link"), "dentro da citação vale o de sempre: " + kinds);
  assert.ok(quoted[0].parts.some((x) => x.styles?.[0] === "bold"));
}
{
  const withBlock = richParts("> citação\n```\n> isto é código\n```\n> outra", me);
  assert.deepEqual(withBlock.map((p) => p.kind), ["quote", "block", "quote"]);
  assert.equal(withBlock[1].code, "> isto é código", "dentro do bloco não vira citação");
}
{
  const long = Array.from({ length: 45 }, (_, i) => `> l${i}`).join("\n");
  const out = richParts(long, me);
  assert.equal(out[0].kind, "quote");
  assert.equal(out[0].parts.map((x) => x.text).join("").split("\n").length, 40, "até 40 linhas por citação");
  assert.equal(out.length, 2, "o que passa de 40 linhas vira outra citação");
}
// um texto com tudo junto nunca perde caracteres úteis nem vira HTML
assert.equal(richParts("> <b>oi</b>", me)[0].parts[0].text, "<b>oi</b>");

// ---- tela
const view = await readFile(new URL("components/chat/MessageText.tsx", CLIENT), "utf8");
assert.ok(view.includes("function Spoiler") && view.includes("aria-pressed={shown}"), "spoiler clicável e acessível");
assert.ok(view.includes('styled(part.styles, part.text)'), "o texto é desenhado com a formatação");
assert.ok(!view.includes("dangerouslySetInnerHTML"), "nada de HTML");
assert.ok(view.includes("<blockquote") && view.includes('"quote" in group'), "a citação é desenhada");
console.log("routes59 ok");
