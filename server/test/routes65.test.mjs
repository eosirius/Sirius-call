// Testar microfone: contas do medidor (client/src/lib/audio/level.ts) e a ligação do teste (hook e tela).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const src = await readFile(new URL("lib/audio/level.ts", CLIENT), "utf8");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const errSrc = await readFile(new URL("lib/media/errors.ts", CLIENT), "utf8");
const { mediaProblem } = await import("data:text/javascript;base64," + Buffer.from(ts.transpileModule(errSrc, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText).toString("base64"));
const { rmsLevel, levelToFraction, smoothLevel, isClipping, micVerdict, FLOOR_DB, CLIP_FRACTION } = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} != ${b}`);

// ---- rmsLevel
near(rmsLevel([]), 0, "vazio"); near(rmsLevel([0, 0, 0]), 0, "silêncio");
near(rmsLevel([1, 1, 1, 1]), 1, "máximo constante"); near(rmsLevel([-1, -1]), 1, "negativo também");
near(rmsLevel([0.5, -0.5, 0.5, -0.5]), 0.5, "onda quadrada de 0,5");
near(rmsLevel(new Float32Array([0.6, 0.8])), Math.sqrt((0.36 + 0.64) / 2), "Float32Array");
near(rmsLevel([3, 4]), 1, "acima de 1 é cortado em 1");
near(rmsLevel([NaN, Infinity, 0.5, 0.5]), 0.5, "valores quebrados são ignorados, não contam como zero");
near(rmsLevel([NaN, -Infinity]), 0, "só lixo = 0"); near(rmsLevel(["a", null, undefined, 0.5]), 0.5, "não numérico ignorado");
// uma senoide cheia tem RMS de 1/raiz(2)
const sine = Array.from({ length: 1024 }, (_, i) => Math.sin((2 * Math.PI * i) / 64)); near(rmsLevel(sine), Math.SQRT1_2, "senoide");

// ---- levelToFraction
assert.equal(FLOOR_DB, -60);
near(levelToFraction(1), 1, "0 dB"); near(levelToFraction(0), 0, "zero"); near(levelToFraction(0.001), 0, "-60 dB = chão"); near(levelToFraction(0.0001), 0, "abaixo do chão");
near(levelToFraction(0.1), (-20 + 60) / 60, "-20 dB"); near(levelToFraction(0.5), (20 * Math.log10(0.5) + 60) / 60, "-6 dB");
near(levelToFraction(5), 1, "acima de 1"); near(levelToFraction(-0.5), 0, "negativo"); near(levelToFraction(NaN), 0, "NaN"); near(levelToFraction(undefined), 0, "undefined");
let last = -1; for (const r of [0.0011, 0.01, 0.05, 0.1, 0.3, 0.6, 1]) { const f = levelToFraction(r); assert.ok(f > last, "cresce com o volume"); last = f; }

// ---- smoothLevel
near(smoothLevel(0, 1), 0.6, "sobe rápido"); near(smoothLevel(1, 0), 0.88, "desce devagar");
near(smoothLevel(0.5, 0.5), 0.5, "igual não muda"); near(smoothLevel(0, 1, 1, 0.1), 1, "attack 1 acompanha na hora");
near(smoothLevel(NaN, 1), 0.6, "anterior quebrado vira 0"); near(smoothLevel(0.5, NaN), 0.5 + (0 - 0.5) * 0.12, "novo quebrado vira 0");
near(smoothLevel(0.9, 5, 1, 1), 1, "nunca passa de 1"); near(smoothLevel(0.1, -5, 1, 1), 0, "nunca abaixo de 0");
// a barra desce mais devagar do que sobe
let up = 0; for (let i = 0; i < 3; i++) up = smoothLevel(up, 1); let down = 1; for (let i = 0; i < 3; i++) down = smoothLevel(down, 0); assert.ok(1 - up < down, "em 3 leituras sobe mais do que desce");
assert.ok(up > 0.9 && down > 0.65, `${up} ${down}`);

// ---- veredito
assert.equal(CLIP_FRACTION, 0.97); assert.equal(isClipping(0.97), true); assert.equal(isClipping(0.9699), false); assert.equal(isClipping(1), true); assert.equal(isClipping(0), false);
assert.equal(micVerdict(0).tone, "none"); assert.equal(micVerdict(0.08).tone, "none", "0,08 ainda é nada"); assert.equal(micVerdict(0.0801).tone, "low"); assert.equal(micVerdict(NaN).tone, "none");
assert.equal(micVerdict(0.3).tone, "low"); assert.equal(micVerdict(0.449).tone, "low"); assert.equal(micVerdict(0.45).tone, "ok");
assert.equal(micVerdict(0.7).tone, "ok"); assert.equal(micVerdict(0.96).tone, "ok"); assert.equal(micVerdict(0.97).tone, "loud"); assert.equal(micVerdict(1).tone, "loud");
assert.equal(new Set([0, 0.3, 0.7, 1].map((p) => micVerdict(p).text)).size, 4, "cada caso tem o seu texto");
// uma voz normal (RMS em torno de 0,05 a 0,2) cai no "bom"
for (const rms of [0.05, 0.1, 0.2]) assert.equal(micVerdict(levelToFraction(rms)).tone, "ok", `rms ${rms}`);
assert.equal(micVerdict(levelToFraction(0.005)).tone, "low", "sussurro");
assert.equal(micVerdict(levelToFraction(0.0005)).tone, "none", "quase silêncio");

// ---- mediaProblem
for (const [name, kind] of [["NotAllowedError", "denied"], ["PermissionDeniedError", "denied"], ["SecurityError", "denied"], ["NotFoundError", "missing"], ["OverconstrainedError", "missing"], ["DevicesNotFoundError", "missing"], ["NotReadableError", "busy"], ["TrackStartError", "busy"], ["AbortError", "busy"], ["Qualquer", "other"], ["", "other"], [undefined, "other"], [5, "other"], ["toString", "other"], ["__proto__", "other"]]) {
  assert.equal(mediaProblem(name, "microfone").kind, kind, String(name));
}
assert.ok(mediaProblem("NotAllowedError", "microfone").text.includes("microfone")); assert.ok(mediaProblem("NotAllowedError", "câmera").text.includes("câmera"), "o texto cita o aparelho certo");
assert.equal(new Set(["NotAllowedError", "NotFoundError", "NotReadableError", "x"].map((n) => mediaProblem(n, "câmera").text)).size, 4, "um texto para cada caso");
assert.ok(!errSrc.includes("livekit"));

const tabText = await readFile(new URL("components/settings/AudioVideoTab.tsx", CLIENT), "utf8");
// ---- ligações
const hook = await readFile(new URL("hooks/useMicTest.ts", CLIENT), "utf8");
for (const needle of ["stream.getTracks().forEach((t) => t.stop())", "context.close()", "clearInterval(timer)", "clearTimeout(limit)", 'document.removeEventListener("visibilitychange"', "MIC_TEST_MAX_MS = 30_000", 'mediaProblem(err instanceof DOMException ? err.name : "", "microfone")', "if (mine !== run.current)"]) assert.ok(hook.includes(needle), needle);
assert.ok(!hook.includes("MediaRecorder") && !hook.includes("fetch("), "nada é gravado nem enviado");
const cam = await readFile(new URL("hooks/useCameraTest.ts", CLIENT), "utf8");
for (const needle of ["media.getTracks().forEach((t) => t.stop())", "CAMERA_TEST_MAX_MS = 60_000", "clearTimeout(limit)", 'document.removeEventListener("visibilitychange"', 'mediaProblem(err instanceof DOMException ? err.name : "", "câmera")', "if (mine !== run.current)"]) assert.ok(cam.includes(needle), needle);
assert.ok(!cam.includes("MediaRecorder") && !cam.includes("fetch("), "a prévia não grava nem envia");
const camView = await readFile(new URL("components/settings/CameraTest.tsx", CLIENT), "utf8");
assert.ok(camView.includes("muted") && camView.includes("scaleX(-1)"), "prévia muda (sem eco) e espelhada");
assert.ok(tabSrc().includes("<CameraTest deviceId={camera.selectedId || null} />"), "a prévia usa a câmera escolhida");
function tabSrc() { return tabText; }
const view = await readFile(new URL("components/settings/MicTest.tsx", CLIENT), "utf8");
assert.ok(view.includes('role="meter"') && view.includes("aria-valuenow"), "a barra tem papel de medidor para leitor de tela");
const tab = tabText;
assert.ok(tab.includes("<MicTest deviceId={microphone.selectedId || null} />"), "o teste usa o microfone escolhido");
assert.ok(!src.includes("livekit") && !src.includes("window") && !src.includes("navigator"), "level.ts é puro");
console.log("routes65 ok");
