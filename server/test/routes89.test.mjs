// "Baixar a conversa do canal em .txt" (client/src/lib/chat/exportText.ts + paleta).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/exportText.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const at = (d, h, mi) => new Date(2026, 11, d, h, mi).getTime();
const msg = (over) => ({ id: 1, channelId: "c", authorId: "a", authorName: "Ana", body: "oi", attachment: null, sticker: null, reactions: [], replyTo: null, createdAt: at(24, 14, 5), ...over });

// cleanLine
assert.equal(m.cleanLine("  oi\u0000\u0007 \u202eabc\u200f  "), "oi abc");
assert.equal(m.cleanLine("a\tb"), "a\tb", "tab fica");

// dayHeading (24/12/2026 é quinta-feira)
assert.equal(m.dayHeading(at(24, 10, 0)), "quinta-feira, 24/12/2026");
assert.equal(m.dayHeading(new Date(2026, 0, 3, 9).getTime()), "sábado, 03/01/2026");

// messageLines
assert.deepEqual(m.messageLines(msg({})), ["[14:05] Ana: oi"]);
assert.deepEqual(m.messageLines(msg({ createdAt: at(24, 9, 7), body: "bom dia" })), ["[09:07] Ana: bom dia"], "zero à esquerda");
assert.deepEqual(m.messageLines(msg({ body: "linha 1\nlinha 2\r\n\r\nlinha 4" })), ["[14:05] Ana: linha 1", "    linha 2", "", "    linha 4"], "continuação recuada");
assert.deepEqual(m.messageLines(msg({ body: "\n\n  oi  \n\n" })), ["[14:05] Ana: oi"], "linhas vazias nas pontas somem");
assert.deepEqual(m.messageLines(msg({ replyTo: { id: 1, authorId: "b", authorName: "Bia", preview: "x", kind: "text" } })), ["[14:05] Ana (respondendo a Bia): oi"]);
assert.deepEqual(m.messageLines(msg({ editedAt: 5 })), ["[14:05] Ana (editada): oi"]);
assert.deepEqual(m.messageLines(msg({ editedAt: null })), ["[14:05] Ana: oi"]);
assert.deepEqual(m.messageLines(msg({ body: "", attachment: { key: "k", kind: "image", mime: "image/png", size: 1 } })), ["[14:05] Ana: [foto]"]);
assert.deepEqual(m.messageLines(msg({ body: "olha", attachment: { key: "k", kind: "video", mime: "video/mp4", size: 1 } })), ["[14:05] Ana: [vídeo] olha"]);
assert.deepEqual(m.messageLines(msg({ body: "", sticker: "s:feliz" })), ["[14:05] Ana: [figurinha]"]);
assert.deepEqual(m.messageLines(msg({ body: "", authorName: "" })), ["[14:05] ?:"], "sem nome e sem texto");
assert.deepEqual(
  m.messageLines(msg({ body: "", poll: { question: "Pizza?", options: [{ id: "1", text: "Sim", votes: 2 }, { id: "2", text: "Não", votes: 0 }], voterCount: 2, anonymous: false, multiple: false, closed: false, closedAt: null, createdBy: "a" } })),
  ["[14:05] Ana: [enquete] Pizza? — Sim (2), Não (0)"]
);
assert.match(m.messageLines(msg({ body: "", poll: { question: "Q", options: [{ id: "1", text: "A", votes: 1 }], voterCount: 1, anonymous: false, multiple: false, closed: true, closedAt: 1, createdBy: "a" } }))[0], / — encerrada$/);
const ev = { title: "Jogos", description: "", startsAt: at(25, 20, 30), createdBy: "a", createdByName: "Ana", status: "upcoming", counts: {}, people: {}, cancelled: false };
assert.deepEqual(m.messageLines(msg({ body: "", event: ev })), ["[14:05] Ana: [evento] Jogos — 25/12 20:30"]);
assert.match(m.messageLines(msg({ body: "", event: { ...ev, cancelled: true } }))[0], / — cancelado$/);
assert.deepEqual(
  m.messageLines(msg({ reactions: [{ emoji: "👍", users: ["a", "b"] }, { emoji: "❤", users: [] }, { emoji: "😂", users: ["c"] }] })),
  ["[14:05] Ana: oi", "    reações: 👍 2, 😂 1"],
  "reação sem ninguém não aparece"
);
assert.deepEqual(m.messageLines(msg({ thread: { title: "Plano", replies: 1, lastAt: 1, archived: false, archiveAt: null } })), ["[14:05] Ana: oi", "    tópico: Plano (1 resposta)"]);
assert.match(m.messageLines(msg({ thread: { title: "Plano", replies: 3, lastAt: 1, archived: false, archiveAt: null } }))[1], /\(3 respostas\)$/);

// exportChatText
const now = at(31, 17, 9);
const two = [msg({ id: 1, createdAt: at(30, 23, 59), body: "boa noite" }), msg({ id: 2, createdAt: at(31, 0, 1), authorName: "Bia", body: "virou o ano" }), msg({ id: 3, createdAt: at(31, 8, 0), body: "bom dia" })];
const text = m.exportChatText({ channelName: "geral", groupName: "Amigos", messages: two, now });
assert.equal(
  text,
  [
    "Sirius-call · Amigos · geral",
    "Baixada em quinta-feira, 31/12/2026 às 17:09 · 3 mensagens",
    "Só entram as mensagens que estavam carregadas neste aparelho.",
    "",
    "== quarta-feira, 30/12/2026 ==",
    "[23:59] Ana: boa noite",
    "",
    "== quinta-feira, 31/12/2026 ==",
    "[00:01] Bia: virou o ano",
    "[08:00] Ana: bom dia",
    "",
  ].join("\n")
);
const one = m.exportChatText({ channelName: "geral", groupName: "Amigos", messages: [msg({})], now });
assert.match(one, /· 1 mensagem\n/);
const none = m.exportChatText({ channelName: "geral", groupName: "", messages: [], now });
assert.match(none, /^Sirius-call · geral\n/, "sem nome de constelação");
assert.match(none, /· 0 mensagens\n/);
// teto
const many = Array.from({ length: m.EXPORT_LIMIT + 5 }, (_, i) => msg({ id: i, body: `m${i}` }));
const big = m.exportChatText({ channelName: "geral", groupName: "A", messages: many, now });
assert.ok(!big.includes("] Ana: m4\n"), "as mais antigas saem");
assert.ok(big.includes("] Ana: m5\n"), "fica a partir da 6ª");
assert.ok(big.includes(`] Ana: m${m.EXPORT_LIMIT + 4}\n`));
assert.match(big, new RegExp(`· ${m.EXPORT_LIMIT} mensagens\\n`));
assert.equal(m.EXPORT_LIMIT, 2000);

// exportFileName
assert.equal(m.exportFileName("geral", now), "conversa-geral-2026-12-31.txt");
assert.equal(m.exportFileName("sala de jogos", at(3, 1, 1)), "conversa-sala-de-jogos-2026-12-03.txt");
assert.equal(m.exportFileName("../../etc/passwd:*?", now), "conversa-etcpasswd-2026-12-31.txt", "nada de barra nem símbolo");
assert.equal(m.exportFileName("sala 2", now), "conversa-sala-2-2026-12-31.txt", "números ficam");
assert.equal(m.exportFileName("🎮", now), "conversa-canal-2026-12-31.txt", "só símbolos: nome padrão");
assert.equal(m.exportFileName("açaí ñ", now), "conversa-açaí-ñ-2026-12-31.txt", "letras de qualquer língua ficam");
assert.ok(m.exportFileName("x".repeat(100), now).length <= "conversa-".length + 40 + "-2026-12-31.txt".length);

// exportNotice
assert.match(m.exportNotice(0), /Nada para baixar/);
assert.match(m.exportNotice(-3), /Nada para baixar/);
assert.equal(m.exportNotice(1), "Conversa baixada: 1 mensagem.");
assert.equal(m.exportNotice(7), "Conversa baixada: 7 mensagens.");
assert.equal(m.exportNotice(5000), "Conversa baixada: 2000 mensagens.");

// ligação
const cmds = await read("lib/commands.ts");
assert.match(cmds, /if \(ctx\.exportChat\) \{/);
assert.match(cmds, /id: "action:export-chat"/);
assert.match(cmds, /run: ctx\.exportChat\.run/);
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /if \(!chatChannel\) return undefined;/, "só com canal de constelação aberto");
assert.match(frame, /chatStore\.getChannel\(channel\.id\)/);
assert.match(frame, /if \(messages\.length === 0\) \{/);
assert.match(frame, /exportFileName\(channel\.name, now\)/);
assert.match(frame, /^\s*exportChat,$/m, "entra no contexto dos comandos");
assert.match(frame, /markAllRead, exportChat(, showReadToast)?\]/, "e nas dependências do memo");

console.log("routes89 ok");
