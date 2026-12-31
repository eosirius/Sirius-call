// Caixa de menções no app (client/src/lib/chat/mentionsInbox.ts, MentionsInbox.tsx, ChatPanel, lib/api.ts).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/mentionsInbox.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

// Lugar: canal e constelação
assert.equal(m.mentionPlace({ channelName: "geral", groupName: "Nave" }), "# geral · Nave");
assert.equal(m.mentionPlace({ channelName: "geral", groupName: null }), "# geral");
assert.equal(m.mentionPlace({ channelName: "geral", groupName: "" }), "# geral", "nome vazio não deixa ponto solto");

// Destino: mensagem normal rola até ela; resposta de tópico leva à origem
assert.deepEqual(m.mentionTarget({ id: 12, channelId: "ch:1", threadId: null }), { channelId: "ch:1", jumpTo: 12 });
assert.deepEqual(m.mentionTarget({ id: 12, channelId: "ch:1", threadId: 5 }), { channelId: "ch:1", jumpTo: 5 });
assert.deepEqual(m.mentionTarget({ id: 12, channelId: "ch:1", threadId: 0 }), { channelId: "ch:1", jumpTo: 0 }, "0 é um id, não 'sem tópico'");

// Ligação
const api = await read("lib/api.ts");
assert.match(api, /export async function listMentions\(\): Promise<SearchMessageHit\[\]>/);
assert.match(api, /request<\{ mentions: SearchMessageHit\[\] \}>\("\/api\/mentions"\)\)\.mentions/);
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /lazy\(\(\) => import\("\.\/MentionsInbox"\)\)/, "baixa só quando abre");
assert.match(panel, /\{!threadId && group && \(/, "só em canal de constelação, fora do painel de tópico");
assert.match(panel, /mentionTarget\(hit\)/);
assert.match(panel, /store\.requestJump\(target\.channelId, target\.jumpTo\)/);
assert.match(panel, /if \(target\.channelId !== channelId\) openChat\(target\.channelId\)/);
const box = await read("components/chat/MentionsInbox.tsx");
assert.match(box, /listMentions\(\)/);
assert.match(box, /Escape/);
assert.match(box, /Ninguém citou você/);
assert.match(box, /role="alert"/);
assert.match(box, /let alive = true/, "não mexe no estado depois de fechar");
assert.doesNotMatch(box, /dangerouslySetInnerHTML/, "o trecho é sempre texto puro");
assert.doesNotMatch(box, /#[0-9a-fA-F]{3,6}\b/, "sem cor fixa");
const icons = await read("components/icons.tsx");
assert.match(icons, /export const AtSignIcon/);

// O servidor entrega o que o app lê
const server = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
assert.match(server, /app\.use\("\/api\/mentions", requireSession, mentionsRouter\)/, "rota atrás da sessão");

console.log("routes81 ok");
