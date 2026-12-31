// Aviso de versão nova (client/src/lib/pwa/newVersion.ts + hooks/useNewVersion.ts + components/NewVersionNotice.tsx).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require(process.env.SIRIUS_TS_MODULE ?? "typescript");
const CLIENT = new URL("../../client/src/", import.meta.url);
const read = (p) => readFile(new URL(p, CLIENT), "utf8");
const js = ts.transpileModule(await read("lib/pwa/newVersion.ts"), { compilerOptions: { module: "ESNext", target: "ES2022" } }).outputText;
const m = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));

assert.equal(m.CHECK_EVERY_MS, 300000);
assert.equal(m.MIN_GAP_MS, 60000);

// entryOf: o index.html que o Vite gera
const vite = `<!doctype html><html><head><meta charset="UTF-8" />
<script>/* aplica o tema */ document.documentElement.dataset.theme="x"</script>
<link rel="icon" href="/favicon.svg" />
<script type="module" crossorigin src="/assets/index-AbC123.js"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-react-9f8e.js">
<link rel="stylesheet" crossorigin href="/assets/index-Zz9.css"></head><body><div id="root"></div></body></html>`;
assert.equal(m.entryOf(vite), "/assets/index-AbC123.js");
assert.equal(m.entryOf(vite.replace("AbC123", "NOVO99")), "/assets/index-NOVO99.js", "outro build, outro endereço");
assert.equal(m.entryOf('<script src="/assets/index-x.js" type="module"></script>'), "/assets/index-x.js", "atributos em outra ordem");
assert.equal(m.entryOf("<SCRIPT TYPE='module' SRC='/assets/index-y.js'></SCRIPT>"), "/assets/index-y.js", "maiúsculas e aspas simples");
assert.equal(m.entryOf('<script type="module" src="/src/main.tsx"></script>'), null, "desenvolvimento: sem /assets/");
assert.equal(m.entryOf('<script src="/assets/old.js"></script>'), null, "script comum não é o principal");
assert.equal(m.entryOf('<script type="module">import "/assets/x.js"</script>'), null, "módulo inline");
assert.equal(m.entryOf('<script type = "module" src = "/assets/index-sp.js"></script>'), "/assets/index-sp.js", "espaços em volta do =");
assert.equal(m.entryOf(""), null);
assert.equal(m.entryOf("<html>sem nada</html>"), null);
assert.equal(m.entryOf('<script type="module" src="/assets/a.js"></script><script type="module" src="/assets/b.js"></script>'), "/assets/a.js", "o primeiro");
assert.equal(m.entryOf('<script type="text/javascript" src="/assets/a.js"></script>'), null);
// página de erro do servidor dormindo (sem script) não vira "versão nova"
assert.equal(m.isNewVersion("/assets/index-a.js", m.entryOf("<html><body>Servidor acordando...</body></html>")), false);

// isNewVersion
assert.equal(m.isNewVersion("/assets/a.js", "/assets/b.js"), true);
assert.equal(m.isNewVersion("/assets/a.js", "/assets/a.js"), false);
assert.equal(m.isNewVersion(null, "/assets/a.js"), false, "dev: sem script carregado");
assert.equal(m.isNewVersion("/assets/a.js", null), false, "resposta sem script");
assert.equal(m.isNewVersion(null, null), false);

// shouldCheckNow
assert.equal(m.shouldCheckNow(1000, null), true, "nunca conferiu");
assert.equal(m.shouldCheckNow(1000 + 59999, 1000), false);
assert.equal(m.shouldCheckNow(1000 + 60000, 1000), true, "no limite vale");
assert.equal(m.shouldCheckNow(5000, 5000), false);

// ligação
const hook = await read("hooks/useNewVersion.ts");
assert.match(hook, /if \(!import\.meta\.env\.PROD \|\| typeof document === "undefined"\) return;/, "só em produção");
assert.match(hook, /script\[type="module"\]\[src\*="\/assets\/"\]/);
assert.match(hook, /fetch\("\/", \{ cache: "no-store"/, "sempre o index.html novo");
assert.match(hook, /if \(!res\.ok\) return;/);
assert.match(hook, /window\.setInterval\(\(\) => void check\(\), CHECK_EVERY_MS\)/);
assert.match(hook, /addEventListener\("visibilitychange", onVisible\)/);
assert.match(hook, /removeEventListener\("visibilitychange", onVisible\)/, "limpa ao sair");
assert.match(hook, /window\.clearInterval\(timer\)/);
assert.match(hook, /if \(mine === null\) return;/);
assert.match(hook, /lastCheck\.current = Date\.now\(\);/, "marca a conferência (o foco da aba não repete a cada troca)");
const notice = await read("components/NewVersionNotice.tsx");
assert.match(notice, /if \(!available \|\| hidden\) return null;/);
assert.match(notice, /onClick=\{\(\) => window\.location\.reload\(\)\}/, "só recarrega quando a pessoa clica");
assert.match(notice, /setHidden\(true\)/);
assert.ok(!/location\.reload\(\)/.test(hook), "o hook nunca recarrega sozinho");
const app = await read("App.tsx");
assert.match(app, /<WhatsNewController userId=\{user\.id\} inCall=\{session !== null\} \/>\s+<NewVersionNotice \/>/);

console.log("routes98 ok");
