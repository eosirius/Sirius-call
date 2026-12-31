// Roda os testes do servidor SEM depender de nada fora do projeto: nem LiveKit de verdade, nem banco, nem o seu .env.
//   npm run test:server            (na raiz)   ou   npm test -w server
//   npm run test:server -- 25 33   (só os testes cujo nome contém 25 ou 33)
//
// Como funciona:
//  1. compila o servidor para server/.test-build (a pasta dist/ não é tocada);
//  2. troca o LiveKit por um de mentira (stubs/livekit.js), o Express por um que só guarda as rotas (para chamar os handlers
//     sem abrir porta) e o dotenv por um vazio (os testes NUNCA leem o seu .env);
//  3. roda cada arquivo *.test.mjs num processo próprio, com um ambiente limpo (só PATH e pastas do sistema + LiveKit falso):
//     DATABASE_URL e demais segredos do seu computador não chegam aos testes, então nada é gravado no seu banco de verdade.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.dirname(testDir);
const build = path.join(serverDir, ".test-build");
const stubs = path.join(testDir, "stubs");

// Ambiente dos testes: só o que o Node precisa para rodar. Nada do seu .env, nada de DATABASE_URL.
const KEEP = ["PATH", "Path", "PATHEXT", "SystemRoot", "SYSTEMROOT", "windir", "COMSPEC", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "LANG", "TZ"];
const cleanEnv = () => {
  const env = {};
  for (const key of KEEP) if (process.env[key] !== undefined) env[key] = process.env[key];
  return { ...env, LIVEKIT_URL: "wss://teste.invalid", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s", NODE_ENV: "test" };
};

// Testes que precisam de algo a mais (os demais rodam só com o ambiente limpo).
const EXTRA = {
  "routes10.test.mjs": { nodeArgs: ["--require", path.join(stubs, "fakedate.cjs")] }, // relógio fixo em 21/12/2026
  "routes12.test.mjs": { livekit: "livekit12.js" }, // outro LiveKit de mentira
  "routes14.test.mjs": { env: { CHAT_IMAGE_MAX_MB: "1", CHAT_VIDEO_MAX_MB: "2", CHAT_MEDIA_TOTAL_MB: "3" } },
};

function compile() {
  if (path.basename(build) !== ".test-build") throw new Error("pasta de build inesperada");
  rmSync(build, { recursive: true, force: true });
  const require = createRequire(path.join(serverDir, "package.json"));
  const tsc = process.env.SIRIUS_TSC_BIN ?? require.resolve("typescript/bin/tsc");
  const result = spawnSync(process.execPath, [tsc, "-p", path.join(serverDir, "tsconfig.json"), "--outDir", build], { cwd: serverDir, encoding: "utf8" });
  if (result.status !== 0 && !process.env.SIRIUS_TEST_IGNORE_TSC_ERRORS) {
    process.stdout.write(`${result.stdout}${result.stderr}`);
    console.error("\nO servidor não compila (erros de tipo acima). Rode `npm run typecheck`, corrija e tente de novo.");
    process.exit(1);
  }
  if (!existsSync(path.join(build, "index.js"))) {
    console.error("A compilação não gerou arquivos.");
    process.exit(1);
  }
}

function installStubs() {
  cpSync(path.join(stubs, "livekit.js"), path.join(build, "services", "livekit.js"));
  for (const name of ["express", "dotenv"]) {
    mkdirSync(path.join(build, "node_modules", name), { recursive: true });
    cpSync(path.join(stubs, name), path.join(build, "node_modules", name), { recursive: true });
  }
  writeFileSync(path.join(build, "package.json"), '{"type":"module"}\n');
}

const only = process.argv.slice(2);
const files = readdirSync(testDir)
  .filter((f) => f.endsWith(".test.mjs"))
  .filter((f) => only.length === 0 || only.some((o) => f.includes(o)))
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
if (files.length === 0) {
  console.error("Nenhum teste combina com o que você pediu.");
  process.exit(1);
}

console.log("Compilando o servidor para teste...");
compile();
installStubs();

let failed = 0;
const started = Date.now();
for (const file of files) {
  const extra = EXTRA[file] ?? {};
  if (extra.livekit) cpSync(path.join(stubs, extra.livekit), path.join(build, "services", "livekit.js"));
  const t0 = Date.now();
  const run = spawnSync(process.execPath, [...(extra.nodeArgs ?? []), path.join(testDir, file)], {
    cwd: serverDir,
    env: { ...cleanEnv(), ...(extra.env ?? {}) },
    encoding: "utf8",
    timeout: 120_000,
  });
  if (extra.livekit) cpSync(path.join(stubs, "livekit.js"), path.join(build, "services", "livekit.js"));
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (run.status === 0) console.log(`  ok    ${file} (${secs}s)`);
  else {
    failed++;
    console.log(`  FALHOU ${file} (${secs}s)${run.error ? ` ${run.error.message}` : ""}`);
    const text = `${run.stdout ?? ""}${run.stderr ?? ""}`.split("\n").filter((l) => !/^\s+at /.test(l)).slice(-25).join("\n");
    console.log(text.replace(/^/gm, "      "));
  }
}
rmSync(build, { recursive: true, force: true });
console.log(`\n${files.length - failed} de ${files.length} testes passaram em ${((Date.now() - started) / 1000).toFixed(0)} s.`);
process.exit(failed === 0 ? 0 : 1);
