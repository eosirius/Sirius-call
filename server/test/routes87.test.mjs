// Ctrl+Shift+F "buscar neste canal" (client/src/lib/search/inChannel.ts, hook, AppFrame, CommandPalette).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { parseSearch } from "../.test-build/search/fold.js";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/search/inChannel.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

// prefixo
assert.equal(m.channelSearchPrefix("geral"), "em:geral ");
assert.equal(m.channelSearchPrefix("sala de jogos"), 'em:"sala de jogos" ');
assert.equal(m.channelSearchPrefix("  geral  "), "em:geral ");
assert.equal(m.channelSearchPrefix("# geral"), "em:geral ", "o # da tela não entra");
assert.equal(m.channelSearchPrefix("sala   de   jogos"), 'em:"sala de jogos" ', "espaços repetidos viram um");
assert.equal(m.channelSearchPrefix('di"vertido'), "em:divertido ", "aspas saem (o filtro não as entende)");
assert.equal(m.channelSearchPrefix(""), "");
assert.equal(m.channelSearchPrefix("   "), "");
assert.equal(m.channelSearchPrefix(null), "");
assert.equal(m.channelSearchPrefix(undefined), "");
assert.equal(m.channelSearchPrefix('"'), "");
const long = m.channelSearchPrefix("a".repeat(80));
assert.equal(long, `em:${"a".repeat(40)} `, "no máximo 40 letras, o que o servidor lê");
assert.equal(m.channelSearchPrefix("x".repeat(39) + " y"), `em:${"x".repeat(39)} `, "cortado no espaço: sobra uma palavra, sem aspas nem espaço solto");
assert.equal(m.channelSearchPrefix("x".repeat(30) + " yy zz"), `em:"${"x".repeat(30)} yy zz" `);

// o servidor entende o que o app escreve (o filtro vira o canal certo, o resto da busca continua livre)
for (const [name, folded] of [["geral", "geral"], ["sala de jogos", "sala de jogos"], ["Música & Vídeo", "musica & video"], ["# Geral", "geral"]]) {
  const typed = m.channelSearchPrefix(name) + "pizza";
  const parsed = parseSearch(typed);
  assert.equal(parsed.filters.channel, folded, name);
  assert.equal(parsed.text, "pizza", name);
}
// só o prefixo (antes de digitar nada) já é uma busca válida de filtro
const only = parseSearch(m.channelSearchPrefix("geral"));
assert.equal(only.filtered, true);
assert.equal(only.text, "");

// tecla
const key = (o) => ({ key: "f", shiftKey: true, ctrlKey: true, metaKey: false, altKey: false, ...o });
assert.equal(m.isChannelSearchKey(key({})), true);
assert.equal(m.isChannelSearchKey(key({ key: "F" })), true, "Shift deixa a letra maiúscula");
assert.equal(m.isChannelSearchKey(key({ ctrlKey: false, metaKey: true })), true, "Cmd no Mac");
assert.equal(m.isChannelSearchKey(key({ shiftKey: false })), false, "Ctrl+F sozinho é do navegador");
assert.equal(m.isChannelSearchKey(key({ ctrlKey: false })), false, "Shift+F é só uma letra");
assert.equal(m.isChannelSearchKey(key({ altKey: true })), false);
assert.equal(m.isChannelSearchKey(key({ key: "g" })), false);

// ligação
const hook = await read("hooks/useChannelSearchShortcut.ts");
assert.match(hook, /aria-modal="true"/, "com janela aberta por cima não age");
assert.match(hook, /e\.preventDefault\(\)/, "o navegador não abre a busca dele");
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /useChannelSearchShortcut\(searchHere\)/);
assert.match(frame, /\.find\(\(c\) => c\.id === openChannelId\)/);
assert.match(frame, /setPaletteQuery\(channelSearchPrefix\(channel\?\.name\)\)/);
assert.match(frame, /setPaletteQuery\(""\);\n\s+setPaletteOpen\(\(open\) => !open\)/, "Ctrl+K abre limpo");
assert.match(frame, /<CommandPalette key=\{paletteQuery\} initialQuery=\{paletteQuery\}/);
const pal = await read("components/shell/CommandPalette.tsx");
assert.match(pal, /useState\(initialQuery\)/);
const help = await read("components/help/ShortcutsHelp.tsx");
assert.match(help, /keys: \[MOD, "Shift", "F"\]/);

console.log("routes87 ok");
