// Galeria de fotos do chat: ← e → na foto ampliada (client/src/lib/chat/gallery.ts, MessageMedia.tsx, ChatPanel).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const src = (await read("lib/chat/gallery.ts")).replace(/^import .*$/gm, "");
const js = ts.transpileModule(src, { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

const img = (key, author = "Ana", at = 1, size = 100) => ({ authorName: author, createdAt: at, attachment: { key, kind: "image", size } });
const vid = (key) => ({ authorName: "Ana", createdAt: 1, attachment: { key, kind: "video", size: 9 } });
const text = { authorName: "Ana", createdAt: 1, attachment: null };
const msgs = [text, img("a", "Ana", 10, 11), vid("v"), { authorName: "Bia", createdAt: 5 }, img("b", "Bia", 20, 22), img("c", "Caio", 30, 33)];

// galleryOf: só fotos, na ordem da tela
const g = m.galleryOf(msgs);
assert.deepEqual(g.map((p) => p.key), ["a", "b", "c"], "vídeo, texto e mensagem sem anexo ficam de fora");
assert.deepEqual(g[1], { key: "b", size: 22, authorName: "Bia", createdAt: 20 });
assert.deepEqual(m.galleryOf([]), []);
assert.deepEqual(m.galleryOf([text, vid("v")]), []);

// photoIndex / neighborPhoto
assert.equal(m.photoIndex(g, "b"), 1);
assert.equal(m.photoIndex(g, "zzz"), -1);
assert.equal(m.neighborPhoto(g, "b", -1).key, "a");
assert.equal(m.neighborPhoto(g, "b", 1).key, "c");
assert.equal(m.neighborPhoto(g, "a", -1), null, "não dá a volta no começo");
assert.equal(m.neighborPhoto(g, "c", 1), null, "não dá a volta no fim");
assert.equal(m.neighborPhoto(g, "zzz", 1), null, "foto que não está na lista (já saiu da tela)");
assert.equal(m.neighborPhoto([], "a", 1), null);
assert.equal(m.neighborPhoto(g, "a", 1).key, "b");

// photoPosition
assert.equal(m.photoPosition(g, "a"), "1 de 3");
assert.equal(m.photoPosition(g, "c"), "3 de 3");
assert.equal(m.photoPosition(g, "zzz"), null);
assert.equal(m.photoPosition([g[0]], "a"), null, "uma foto só: sem contagem");
assert.equal(m.photoPosition([], "a"), null);

// galleryStep: só ← e → puros
const k = (key, extra = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...extra });
assert.equal(m.galleryStep(k("ArrowLeft")), -1);
assert.equal(m.galleryStep(k("ArrowRight")), 1);
assert.equal(m.galleryStep(k("ArrowUp")), null);
assert.equal(m.galleryStep(k("a")), null);
for (const mod of ["ctrlKey", "altKey", "metaKey", "shiftKey"]) { assert.equal(m.galleryStep(k("ArrowLeft", { [mod]: true })), null, mod); assert.equal(m.galleryStep(k("ArrowRight", { [mod]: true })), null, mod); }

// ---- ligação
const media = await read("components/chat/MessageMedia.tsx");
assert.match(media, /useContext\(GalleryContext\)/);
assert.match(media, /neighborPhoto\(photos, shownKey, -1\)/);
assert.match(media, /neighborPhoto\(photos, shownKey, 1\)/);
assert.match(media, /const target = step < 0 \? prev : next;/, "← vai para a anterior, → para a próxima");
assert.match(media, /if \(!open\) return;/, "só escuta o teclado com a foto aberta");
assert.match(media, /setShownKey\(attachment\.key\)/, "abre sempre na foto clicada");
assert.match(media, /aria-label="Foto anterior"/);
assert.match(media, /aria-label="Próxima foto"/);
assert.match(media, /download/);
assert.match(media, /src=\{chatMediaUrl\(shownKey\)\}/, "a foto mostrada é a escolhida, não a da mensagem");
assert.doesNotMatch(media, /#[0-9a-fA-F]{3,6}\b/);
const panel = await read("components/chat/ChatPanel.tsx");
assert.match(panel, /const photos = useMemo\(\(\) => galleryOf\(messages\), \[messages\]\)/);
assert.match(panel, /<GalleryContext\.Provider value=\{photos\}>/);
assert.match(panel, /<\/ol>\n\s+<\/GalleryContext\.Provider>/);
const ctx = await read("contexts/galleryContext.ts");
assert.match(ctx, /createContext<readonly GalleryPhoto\[\]>\(\[\]\)/, "fora do chat a lista é vazia");

console.log("routes86 ok");
