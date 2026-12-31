// Aniversário no cliente (client/src/lib/birthday.ts + BirthdaySection + lista de membros + cartão).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/birthday.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const at = (y, mo, d, h = 12) => new Date(y, mo - 1, d, h, 30);

// daysInMonth
assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m.daysInMonth), [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
assert.equal(m.daysInMonth(0), 31, "mês fora da lista: 31"); assert.equal(m.daysInMonth(13), 31);
assert.equal(m.MONTH_NAMES.length, 12); assert.equal(m.MONTH_NAMES[0], "janeiro"); assert.equal(m.MONTH_NAMES[2], "março"); assert.equal(m.MONTH_NAMES[11], "dezembro");

// validBirthday
assert.deepEqual(m.validBirthday({ day: 7, month: 9 }), { day: 7, month: 9 });
assert.deepEqual(m.validBirthday({ day: 7, month: 9, year: 2000 }), { day: 7, month: 9 }, "ano não passa");
for (const v of [null, undefined, 5, "7/9", [], {}, { day: 7 }, { day: "7", month: 9 }, { day: 31, month: 4 }, { day: 30, month: 2 }, { day: 0, month: 1 }, { day: 1, month: 13 }, { day: 5, month: 0 }, { day: 1.5, month: 1 }, { day: NaN, month: 1 }]) assert.equal(m.validBirthday(v), null, JSON.stringify(v));
assert.deepEqual(m.validBirthday({ day: 29, month: 2 }), { day: 29, month: 2 });

// daysUntilBirthday
assert.equal(m.daysUntilBirthday({ day: 31, month: 12 }, at(2026, 12, 31, 0)), 0, "hoje, meia-noite");
assert.equal(m.daysUntilBirthday({ day: 31, month: 12 }, at(2026, 12, 31, 23)), 0, "hoje, fim do dia");
assert.equal(m.daysUntilBirthday({ day: 1, month: 1 }, at(2026, 12, 31)), 1, "virada de ano: amanhã");
assert.equal(m.daysUntilBirthday({ day: 30, month: 12 }, at(2026, 12, 31)), 364, "ontem: só no ano que vem");
assert.equal(m.daysUntilBirthday({ day: 5, month: 1 }, at(2026, 12, 31)), 5);
assert.equal(m.daysUntilBirthday({ day: 10, month: 6 }, at(2026, 6, 3)), 7);
assert.equal(m.daysUntilBirthday({ day: 3, month: 3 }, at(2026, 2, 27)), 4, "fevereiro de 2026 tem 28 dias");
assert.equal(m.daysUntilBirthday({ day: 1, month: 3 }, at(2028, 2, 27)), 3, "fevereiro de 2028 tem 29 dias");
// 29 de fevereiro: em ano comum comemora no dia 28
assert.equal(m.daysUntilBirthday({ day: 29, month: 2 }, at(2026, 2, 28)), 0, "2026 não é bissexto: 28/02");
assert.equal(m.daysUntilBirthday({ day: 29, month: 2 }, at(2028, 2, 28)), 1, "2028 é bissexto: 29/02 ainda vem");
assert.equal(m.daysUntilBirthday({ day: 29, month: 2 }, at(2028, 2, 29)), 0);
assert.equal(m.daysUntilBirthday({ day: 29, month: 2 }, at(2028, 3, 1)), 364, "depois de 29/02/2028, o próximo é 28/02/2029");
assert.equal(m.daysUntilBirthday({ day: 29, month: 2 }, at(2027, 12, 31)), 60, "de 31/12/2027 até 29/02/2028");
assert.equal(m.daysUntilBirthday({ day: 29, month: 2 }, at(2100, 2, 28)), 0, "2100 não é bissexto (divisível por 100)");
assert.equal(m.daysUntilBirthday({ day: 29, month: 2 }, at(2000, 2, 29)), 0, "2000 é bissexto (divisível por 400)");

// isBirthdayToday
assert.equal(m.isBirthdayToday({ day: 31, month: 12 }, at(2026, 12, 31)), true);
assert.equal(m.isBirthdayToday({ day: 30, month: 12 }, at(2026, 12, 31)), false);
assert.equal(m.isBirthdayToday(null, at(2026, 12, 31)), false); assert.equal(m.isBirthdayToday(undefined), false);
assert.equal(m.isBirthdayToday({ day: 31, month: 4 }, at(2026, 4, 30)), false, "dado inválido nunca comemora");
assert.equal(m.isBirthdayToday({ day: 31, month: 4 }, at(2026, 5, 1)), false);

// birthdayLabel / birthdayNote
assert.equal(m.birthdayLabel({ day: 7, month: 9 }), "7 de setembro"); assert.equal(m.birthdayLabel({ day: 1, month: 1 }), "1 de janeiro");
const b = { day: 7, month: 9 };
assert.equal(m.birthdayNote(b, at(2026, 9, 7)), "🎂 Faz aniversário hoje!");
assert.equal(m.birthdayNote(b, at(2026, 9, 6)), "🎂 Aniversário amanhã");
assert.equal(m.birthdayNote(b, at(2026, 9, 5)), "🎂 Aniversário em 2 dias (7 de setembro)");
assert.equal(m.birthdayNote(b, at(2026, 8, 31)), "🎂 Aniversário em 7 dias (7 de setembro)", "7 dias ainda aparece");
assert.equal(m.birthdayNote(b, at(2026, 8, 30)), null, "8 dias: não aparece");
assert.equal(m.birthdayNote(b, at(2026, 9, 8)), null, "já passou");
assert.equal(m.birthdayNote(null, at(2026, 9, 7)), null); assert.equal(m.birthdayNote({ day: 99, month: 9 }, at(2026, 9, 7)), null);

// dayKey / shouldGreet
assert.equal(m.dayKey(at(2026, 12, 31)), "2026-12-31"); assert.equal(m.dayKey(at(2027, 1, 5)), "2027-01-05", "zeros à esquerda"); assert.equal(m.dayKey(at(2026, 9, 7, 23)), "2026-09-07");
assert.equal(m.shouldGreet({ day: 7, month: 9 }, null, at(2026, 9, 7)), true, "no dia, ainda sem parabéns");
assert.equal(m.shouldGreet({ day: 7, month: 9 }, "2026-09-07", at(2026, 9, 7)), false, "já mostrado hoje");
assert.equal(m.shouldGreet({ day: 7, month: 9 }, "2025-09-07", at(2026, 9, 7)), true, "o do ano passado não conta");
assert.equal(m.shouldGreet({ day: 7, month: 9 }, "2026-09-06", at(2026, 9, 7)), true);
assert.equal(m.shouldGreet({ day: 7, month: 9 }, null, at(2026, 9, 8)), false, "fora do dia");
assert.equal(m.shouldGreet(null, null, at(2026, 9, 7)), false, "sem aniversário"); assert.equal(m.shouldGreet({ day: 31, month: 4 }, null, at(2026, 4, 30)), false, "dado inválido");
assert.equal(m.shouldGreet({ day: 29, month: 2 }, null, at(2026, 2, 28)), true, "29/02 em ano comum: 28/02");

// Ligação nas telas
const section = await read("components/profile/BirthdaySection.tsx");
assert.match(section, /getMyBirthday\(\)/); assert.match(section, /saveMyBirthday\(value\)/); assert.match(section, /submit\(null\)/, "tem como remover");
assert.match(section, /day > daysInMonth\(next\)\) setDay\(daysInMonth\(next\)\)/, "trocar de mês corrige o dia que não existe");
assert.match(section, /nunca o ano/);
assert.ok(!/year/i.test(section.replace(/nunca o ano/g, "")), "a tela nunca pede nem manda o ano");
const profile = await read("components/settings/ProfileTab.tsx");
assert.match(profile, /\{isAccount && <BirthdaySection \/>\}/, "só para conta");
const side = await read("components/members/MemberSidebar.tsx");
assert.match(side, /isBirthdayToday\(m\.birthday\) &&/); assert.match(side, /birthday: m\.birthday \?\? null/, "o cartão recebe o aniversário");
const card = await read("components/members/MemberHoverCard.tsx");
assert.match(card, /birthdayNote\(target\.birthday\)/);
const api = await read("lib/api.ts");
assert.match(api, /\/api\/profile\/birthday/); assert.match(api, /birthday\?: \{ day: number; month: number \} \| null/);
const greeting = await read("components/BirthdayGreeting.tsx");
assert.match(greeting, /if \(!isAccount\) return undefined;/, "convidado nunca");
assert.match(greeting, /shouldGreet\(r\.birthday, lastGreeted\(\)\)/);
assert.match(greeting, /localStorage\.setItem\(KEY, dayKey\(\)\)/, "guarda o dia ao dispensar");
assert.match(greeting, /discord-lite:birthday-greeted/);
const appSrc = await read("App.tsx");
assert.match(appSrc, /<BirthdayGreeting name=\{user\.displayName\} isAccount=\{user\.kind === "user"\} \/>/);
console.log("routes70 ok");
