// Trocar de sala dentro da chamada não pode deixar a janela preta: a tela nova entra sem o fade que começa invisível,
// nenhum esmaecimento antigo sobra, e um erro ao desenhar a sala mostra um aviso em vez de apagar o app.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const compile = (code) => ts.transpileModule(code, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;

const classes = new Set();
globalThis.document = { documentElement: { dataset: {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } } };
globalThis.window = { setTimeout: () => 0, matchMedia: () => ({ matches: false }) };
const mod = await import("data:text/javascript;base64," + Buffer.from(compile(await read("lib/motion/ui.ts"))).toString("base64"));

// sem troca: nada marcado
assert.equal(mod.takeRoomSwitch(), false);
// marcar tira o esmaecimento que sobrou e vale UMA vez
classes.add("ui-leaving");
mod.markRoomSwitch();
assert.equal(classes.has("ui-leaving"), false, "esmaecimento antigo removido");
assert.equal(mod.takeRoomSwitch(), true);
assert.equal(mod.takeRoomSwitch(), false, "a marca é consumida");
// o esmaecimento de sair da chamada continua existindo
globalThis.window.setTimeout = (fn) => { fn.__t = true; return 1; };
const p = mod.fadeOutApp(0);
assert.equal(classes.has("ui-leaving"), true);
void p;

// ligação
const app = await read("App.tsx");
assert.match(app, /markRoomSwitch\(\);\s*setSession\(next\);/, "a troca marca antes de trocar a sessão");
assert.match(app, /<RoomErrorBoundary key=\{session\.room\} onExit=\{\(\) => void leaveRoom\(\)\}>[\s\S]*<RoomPage[\s\S]*<\/RoomErrorBoundary>/);
const frame = await read("components/shell/AppFrame.tsx");
assert.match(frame, /const switched = takeRoomSwitch\(\);\s*return !switched && !props\.currentRoom;/, "dentro da chamada nunca há fade de entrada");
assert.match(frame, /useEffect\(\(\) => clearLeaving\(\), \[\]\);/, "todo quadro novo limpa o esmaecimento");
assert.match(await read("lib/motion/ui.ts"), /LEAVING_SAFETY_MS = 900;/, "a rede de segurança é curta");
assert.match(frame, /\$\{fadeIn \? "ui-page " : ""\}relative flex h-full overflow-hidden/);
const boundary = await read("components/RoomErrorBoundary.tsx");
assert.match(boundary, /getDerivedStateFromError\(\): State \{\s*return \{ failed: true \};/);
assert.match(boundary, /if \(!this\.state\.failed\) return this\.props\.children;/);
assert.match(boundary, /onClick=\{this\.props\.onExit\}/);

console.log("routes101 ok");
