// Deslizar a mensagem para a esquerda responde (client/src/lib/chat/swipeReply.ts + ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const js = ts.transpileModule(await read("lib/chat/swipeReply.ts"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

assert.equal(m.SWIPE_REPLY_PX, 72);
assert.equal(m.SWIPE_MAX_PX, 96);
assert.equal(m.SWIPE_DEAD_PX, 12);
assert.equal(m.SWIPE_SLOPE, 0.6);

// isHorizontalIntent
assert.equal(m.isHorizontalIntent(-80, 0), true);
assert.equal(m.isHorizontalIntent(80, 0), false, "para a direita não é o gesto");
assert.equal(m.isHorizontalIntent(0, 0), false);
assert.equal(m.isHorizontalIntent(-100, 60), true, "60% é o limite e ainda vale");
assert.equal(m.isHorizontalIntent(-100, -60), true, "para cima também");
assert.equal(m.isHorizontalIntent(-100, 61), false, "passou de 60%: é rolagem");
assert.equal(m.isHorizontalIntent(-100, -61), false);
assert.equal(m.isHorizontalIntent(-10, 40), false);

// swipeOffset
assert.equal(m.swipeOffset(0, 0), 0);
assert.equal(m.swipeOffset(-11, 0), 0, "dentro da folga: não anda");
assert.equal(m.swipeOffset(-12, 0), -12, "na folga já anda");
assert.equal(m.swipeOffset(-40, 5), -40, "acompanha o dedo");
assert.equal(m.swipeOffset(-96, 0), -96);
assert.equal(m.swipeOffset(-300, 0), -96, "para no máximo");
assert.equal(m.swipeOffset(50, 0), 0, "direita: nada");
assert.equal(m.swipeOffset(-50, 80), 0, "rolando para baixo: não anda");

// shouldReply
assert.equal(m.shouldReply(-72, 0), true, "no limite vale");
assert.equal(m.shouldReply(-71, 0), false);
assert.equal(m.shouldReply(-200, 10), true);
assert.equal(m.shouldReply(72, 0), false);
assert.equal(m.shouldReply(-100, 70), false, "diagonal demais");
assert.equal(m.shouldReply(-100, 60), true);
assert.equal(m.shouldReply(0, 0), false);

// canStartSwipe
const on = (sel) => ({ closest: (s) => (s === "textarea, input, video, audio" ? sel : null) });
assert.equal(m.canStartSwipe(1, false, null), true);
assert.equal(m.canStartSwipe(1, false, {}), true, "alvo sem closest");
assert.equal(m.canStartSwipe(1, false, on(null)), true);
assert.equal(m.canStartSwipe(2, false, null), false, "dois dedos (zoom)");
assert.equal(m.canStartSwipe(0, false, null), false);
assert.equal(m.canStartSwipe(1, true, null), false, "editando");
assert.equal(m.canStartSwipe(1, false, on({})), false, "campo de texto ou vídeo");

// ligação
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /canStartSwipe\(e\.touches\.length, editing, e\.target as Element\)/);
assert.match(panel, /setSwipeX\(swipeOffset\(t\.clientX - start\.x, t\.clientY - start\.y\)\)/);
assert.match(panel, /shouldReply\(t\.clientX - start\.x, t\.clientY - start\.y\)\) onReply\(\)/);
assert.match(panel, /function onTouchCancel\(\) \{\s+swipeStart\.current = null;\s+setSwipeX\(0\);/, "cancelar solta a mensagem");
assert.match(panel, /onTouchStart=\{onTouchStart\}\s+onTouchMove=\{onTouchMove\}\s+onTouchEnd=\{onTouchEnd\}\s+onTouchCancel=\{onTouchCancel\}/);
assert.match(panel, /swipeX !== 0 \? \{ transform: `translateX\(\$\{swipeX\}px\)` \} : undefined/);
assert.match(panel, /msg-row touch-pan-y touch-pinch-zoom /, "só rola na vertical, mas o zoom de pinça continua");
// o fim do toque sempre solta a mensagem, antes de decidir
assert.match(panel, /swipeStart\.current = null;\s+setSwipeX\(0\);\s+const t = e\.changedTouches\[0\];/);

console.log("routes95 ok");
