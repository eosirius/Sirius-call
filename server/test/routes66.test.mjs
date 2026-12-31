// /times e /ordem: sorteio de times e da ordem de jogo (server/src/chat/commands.ts).
import assert from "node:assert/strict";
import { applySlashCommand, COMMANDS, COMMAND_LIMITS } from "../.test-build/chat/commands.js";

const seq = (...vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const run = (text, rng = seq(1)) => applySlashCommand(text, rng);
const real = (text) => applySlashCommand(text); // o sorteio de verdade do servidor
const lines = (o) => { assert.equal(o.kind, "replace", JSON.stringify(o)); return o.body.split("\n"); };

assert.ok(COMMANDS.some((c) => c.name === "times") && COMMANDS.some((c) => c.name === "ordem"));
// rng(max) sempre 1: Fisher-Yates com j = 0 gira a lista (previsível)
{
  const l = lines(run("/times 2 Ana, Bia, Caio, Duda"));
  assert.equal(l[0], "🏆 times sorteados:"); assert.equal(l.length, 3);
  const members = l.slice(1).map((x) => x.replace(/^Time \d: /, "").split(", "));
  assert.deepEqual(members.map((m) => m.length), [2, 2]);
  assert.deepEqual(members.flat().sort(), ["Ana", "Bia", "Caio", "Duda"], "todo mundo entra, ninguém repete");
  assert.ok(l[1].startsWith("Time 1: ") && l[2].startsWith("Time 2: "));
}
{ // tamanhos diferem no máximo 1
  const l = lines(run("/times 3 a, b, c, d, e, f, g"));
  const sizes = l.slice(1).map((x) => x.replace(/^Time \d: /, "").split(", ").length); assert.deepEqual(sizes, [3, 2, 2]);
  assert.equal(sizes.reduce((a, b) => a + b), 7);
}
// separadores
assert.deepEqual(lines(run("/times 2 Ana Bia Caio Duda")).slice(1).map((x) => x.replace(/^Time \d: /, "").split(", ").length), [2, 2], "por espaço");
{ const l = lines(run("/times 2 Ana Maria | Bia Souza | Caio | Duda")); const all = l.slice(1).flatMap((x) => x.replace(/^Time \d: /, "").split(", ")); assert.deepEqual(all.sort(), ["Ana Maria", "Bia Souza", "Caio", "Duda"], "| mantém nomes com espaço"); }
{ const l = lines(run("/times 2 Ana Maria, Bia Souza, Caio")); const all = l.slice(1).flatMap((x) => x.replace(/^Time \d: /, "").split(", ")); assert.deepEqual(all.sort(), ["Ana Maria", "Bia Souza", "Caio"], "vírgula também"); }
assert.deepEqual(lines(run("/times   2    Ana  ,  , Bia ,")).length, 3, "espaços e itens vazios são ignorados");
{ const body = run("/times 2 Ana, Maria | Bia").body; assert.ok(!body.includes("Maria | Bia"), "a barra manda mais que a vírgula"); assert.ok(body.includes("Ana, Maria"), "o nome com vírgula fica inteiro"); }
// o sorteio de verdade espalha: com 4 nomes e 2 times aparecem várias formações, e cada uma é válida
{
  const seen = new Set();
  for (let i = 0; i < 400; i++) { const l = lines(real("/times 2 A B C D")); seen.add(l.slice(1).join("/")); }
  assert.ok(seen.size >= 5, `formações diferentes: ${seen.size}`);
}
// erros
const err = (t) => { const o = run(t); assert.equal(o.kind, "error", t); return o.message; };
assert.ok(err("/times").includes("quantos times")); assert.ok(err("/times 2").includes("quantos times")); assert.ok(err("/times Ana Bia").includes("quantos times")); assert.ok(err("/times dois Ana Bia").includes("quantos times"));
assert.ok(err("/times 1 Ana Bia").includes("2 a 8")); assert.ok(err("/times 0 Ana Bia").includes("2 a 8")); assert.ok(err("/times 9 a b c d e f g h i").includes("2 a 8"));
assert.ok(err("/times 3 Ana Bia").includes("pelo menos 3")); assert.equal(run("/times 2 Ana Bia").kind, "replace", "um nome por time serve");
assert.ok(err(`/times 2 ${Array.from({ length: 31 }, (_, i) => `n${i}`).join(" ")}`).includes("No máximo 30")); assert.equal(run(`/times 2 ${Array.from({ length: 30 }, (_, i) => `n${i}`).join(" ")}`).kind, "replace");
assert.ok(err(`/times 2 ${"x".repeat(31)}, y`).includes("30 caracteres")); assert.equal(run(`/times 2 ${"x".repeat(30)}, y`).kind, "replace");
assert.equal(COMMAND_LIMITS.maxTeams, 8); assert.equal(COMMAND_LIMITS.maxPlayers, 30); assert.equal(COMMAND_LIMITS.maxNameChars, 30);

// ---- /ordem
{
  const l = lines(run("/ordem Ana, Bia, Caio"));
  assert.equal(l[0], "🔀 ordem sorteada:"); assert.equal(l.length, 4);
  assert.deepEqual(l.slice(1).map((x) => x.replace(/^\d+\. /, "")).sort(), ["Ana", "Bia", "Caio"]); assert.deepEqual(l.slice(1).map((x) => x.split(".")[0]), ["1", "2", "3"], "numerada");
}
{ const seen = new Set(); for (let i = 0; i < 300; i++) seen.add(lines(real("/ordem a b c")).slice(1).join("")); assert.equal(seen.size, 6, "as 6 ordens possíveis aparecem"); }
assert.ok(err("/ordem").includes("dois nomes")); assert.ok(err("/ordem Ana").includes("dois nomes")); assert.ok(err(`/ordem ${"y".repeat(40)} b`).includes("30 caracteres"));
assert.equal(lines(run("/ordem A | B | C | D")).length, 5);
// a ordem sorteada nunca perde nem inventa gente, para qualquer sorteio possível
for (const pick of [seq(1), seq(2), seq(3), seq(1, 2, 3), seq(3, 2, 1)]) { const l = lines(run("/ordem a, b, c", pick)); assert.deepEqual(l.slice(1).map((x) => x.replace(/^\d+\. /, "")).sort(), ["a", "b", "c"]); }
// o sorteio usa o gerador do servidor: cada posição pede um número no intervalo certo
{ const asked = []; run("/ordem a, b, c, d", (max) => { asked.push(max); return 1; }); assert.deepEqual(asked, [4, 3, 2], "Fisher-Yates: n, n-1, ..., 2"); }
// "//times" manda o texto sem executar
assert.equal(run("//times 2 a b").body, "/times 2 a b");
console.log("routes66 ok");
