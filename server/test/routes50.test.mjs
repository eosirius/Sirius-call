// Atalhos de teclado da chamada (client/src/lib/callShortcuts.ts) e as ligações de tela.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
const clientSrc = new URL("../../client/src/", import.meta.url);
const src = (f) => readFile(new URL(f, clientSrc), "utf8");
const lib = await import("data:text/javascript;base64," + Buffer.from(ts.transpileModule((await src("lib/callShortcuts.ts")).replace(/^import .*$/gm, ""), { compilerOptions: { module: 99, target: 9 } }).outputText).toString("base64"));

const key = (code, extra = {}) => ({ code, ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, isComposing: false, repeat: false, ...extra });
assert.equal(lib.matchCallShortcut(key("KeyM")), "mic");
assert.equal(lib.matchCallShortcut(key("KeyD")), "deafen");
assert.equal(lib.matchCallShortcut(key("KeyV")), "camera");
// Mac: Cmd no lugar de Ctrl
assert.equal(lib.matchCallShortcut(key("KeyM", { ctrlKey: false, metaKey: true })), "mic");
// sem Shift, sem modificador, com Alt, ou os dois modificadores: nada (não rouba Ctrl+M, Ctrl+D do navegador nem digitação)
assert.equal(lib.matchCallShortcut(key("KeyM", { shiftKey: false })), null);
assert.equal(lib.matchCallShortcut(key("KeyM", { ctrlKey: false })), null, "Shift+M sozinho é digitar um M");
assert.equal(lib.matchCallShortcut(key("KeyM", { altKey: true })), null);
assert.equal(lib.matchCallShortcut(key("KeyM", { metaKey: true })), null, "Ctrl+Cmd juntos não");
// outras teclas, segurar a tecla (repeat) e composição de texto (IME)
assert.equal(lib.matchCallShortcut(key("KeyA")), null);
assert.equal(lib.matchCallShortcut(key("Digit1")), null);
assert.equal(lib.matchCallShortcut(key("KeyM", { repeat: true })), null, "segurar não liga e desliga sem parar");
assert.equal(lib.matchCallShortcut(key("KeyM", { isComposing: true })), null);
// usa `code`: layout diferente (AZERTY etc.) continua valendo pela posição da tecla
assert.equal(lib.matchCallShortcut({ ...key("KeyM"), key: "," }), "mic");
// rótulos
assert.equal(lib.shortcutLabel("mic", false), "Ctrl+Shift+M");
assert.equal(lib.shortcutLabel("deafen", true), "Cmd+Shift+D");
assert.equal(lib.shortcutLabel("camera", false), "Ctrl+Shift+V");

// ligações de tela
const bar = await src("components/ControlBar.tsx");
assert.ok(bar.includes("useCallShortcuts({ mic: () => void toggleMic(), deafen: () => void toggleDeafen(), camera: () => void toggleCamera() })"), "os atalhos chamam as mesmas funções dos botões (e as mesmas regras de cargo)");
for (const s of ['shortcutLabel("mic", mac)', 'shortcutLabel("deafen", mac)', 'shortcutLabel("camera", mac)']) assert.ok(bar.includes(s), `a dica do botão mostra ${s}`);
const hook = await src("hooks/useCallShortcuts.ts");
assert.ok(hook.includes("e.preventDefault()") && hook.includes('removeEventListener("keydown"'), "o hook segura a tecla do navegador e solta o ouvinte");
const help = await src("components/help/ShortcutsHelp.tsx");
for (const k of ['"Mutar ou desmutar o microfone"', '"Ensurdecer ou voltar a ouvir"', '"Ligar ou desligar a câmera"']) assert.ok(help.includes(k), `a ajuda lista ${k}`);
console.log("routes50 ok");
