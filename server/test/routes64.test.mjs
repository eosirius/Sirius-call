// Linha com o nome do dia no chat (client/src/lib/chat/format.ts: dayLabel e startsNewDay).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const src = (await readFile(new URL("lib/chat/format.ts", CLIENT), "utf8")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const { dayLabel, startsNewDay, continuesGroup, formatMessageTime } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

// Datas no fuso do computador (o mesmo que o app usa), para o teste valer em qualquer máquina.
const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const now = at(2026, 12, 31, 15, 30); // quinta-feira

assert.equal(dayLabel(at(2026, 12, 31, 0, 1), now), "Hoje"); assert.equal(dayLabel(at(2026, 12, 31, 23, 59), now), "Hoje");
assert.equal(dayLabel(at(2026, 12, 30, 23, 59), now), "Ontem"); assert.equal(dayLabel(at(2026, 12, 30, 0, 0), now), "Ontem");
assert.equal(dayLabel(at(2026, 12, 29, 12), now), "terça-feira, 29 de dezembro");
assert.equal(dayLabel(at(2026, 12, 24, 9), now), "quinta-feira, 24 de dezembro");
assert.equal(dayLabel(at(2026, 1, 1, 9), now), "quinta-feira, 1 de janeiro", "mesmo ano: com o dia da semana");
assert.equal(dayLabel(at(2025, 12, 31, 9), now), "31 de dezembro de 2025", "outro ano: com o ano e sem o dia da semana");
assert.equal(dayLabel(at(2025, 3, 8, 9), now), "8 de março de 2025");
// virada de mês e de ano: "ontem" é ontem de verdade
assert.equal(dayLabel(at(2026, 12, 31, 10), at(2027, 1, 1, 8)), "Ontem", "virada de ano");
assert.equal(dayLabel(at(2026, 2, 28, 10), at(2026, 3, 1, 8)), "Ontem", "virada de mês");
assert.equal(dayLabel(at(2026, 3, 1, 10), at(2026, 3, 1, 8)), "Hoje", "mensagem à frente do relógio ainda é hoje");
// todos os dias da semana e meses têm nome
const names = new Set(); for (let d = 1; d <= 7; d++) names.add(dayLabel(at(2026, 1, d), at(2026, 6, 15)).split(",")[0]); assert.equal(names.size, 7, [...names].join());
const months = new Set(); for (let m = 1; m <= 12; m++) months.add(dayLabel(at(2026, m, 3), at(2026, 12, 31)).split(" de ")[1]); assert.equal(months.size, 12, [...months].join());
assert.deepEqual([...names].sort(), ["domingo", "quarta-feira", "quinta-feira", "segunda-feira", "sexta-feira", "sábado", "terça-feira"].sort(), "dias da semana com acento");
assert.deepEqual([...months], ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]);
assert.ok(![...names, ...months].some((n) => !n || n === "undefined"));

// startsNewDay
const msg = (createdAt, authorId = "a") => ({ createdAt, authorId, id: createdAt });
assert.equal(startsNewDay(undefined, msg(at(2026, 12, 31))), true, "a primeira da lista leva a linha");
assert.equal(startsNewDay(msg(at(2026, 12, 31, 9)), msg(at(2026, 12, 31, 23))), false, "mesmo dia");
assert.equal(startsNewDay(msg(at(2026, 12, 30, 23, 59)), msg(at(2026, 12, 31, 0, 1))), true, "dois minutos depois, mas outro dia");
assert.equal(startsNewDay(msg(at(2026, 12, 31, 9)), msg(at(2027, 12, 31, 9))), true, "mesmo dia e mês, outro ano");
assert.equal(startsNewDay(msg(at(2026, 11, 30, 9)), msg(at(2026, 12, 30, 9))), true, "mesmo dia, outro mês");
// quem começa um dia novo nunca fica "agrupado" ao anterior (a linha não pode ficar no meio de um bloco)
for (const [a, b] of [[at(2026, 12, 30, 23, 59), at(2026, 12, 31, 0, 0)], [at(2026, 12, 31, 9), at(2026, 12, 31, 9, 1)]]) {
  if (startsNewDay(msg(a), msg(b))) assert.equal(continuesGroup(msg(a), msg(b)), false);
}
assert.equal(formatMessageTime(at(2026, 12, 31, 9, 5), now), "09:05");

// ligação no chat
const panel = await readFile(new URL("components/chat/ChatPanel.tsx", CLIENT), "utf8");
assert.ok(panel.includes("startsNewDay(messages[i - 1], message) &&") && panel.includes("data-day-divider"), "a linha do dia está no chat");
assert.ok(panel.indexOf("data-day-divider") < panel.indexOf("data-unread-divider role"), "o nome do dia vem antes de \"Novas mensagens\"");
console.log("routes64 ok");
