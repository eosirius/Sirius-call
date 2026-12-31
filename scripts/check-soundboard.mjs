// Confere os arquivos de som em client/public/soundboard (npm run check:soundboard). Sem dependências além do typescript do projeto.
// Regras (lib/soundboard/files.ts, as mesmas do app): nome = id do som, .mp3 ou .ogg, até 512 KB e 5,2 s, formato conferido pelos bytes.
// Som sem arquivo não é erro: o app toca o sintetizado. Sai com código 1 se algum arquivo estiver fora das regras.
import { createRequire } from "node:module";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const ts = createRequire(import.meta.url)(process.env.SIRIUS_TS_MODULE ?? "typescript");
const dir = path.join(root, "client", "public", "soundboard");
const lib = path.join(root, "client", "src", "lib", "soundboard");

const catalog = await readFile(path.join(lib, "catalog.ts"), "utf8");
// Os básicos (sintetizados, `{ id: "x", label: "..."`) e os de conquista (`earned("x", "...", "emoji")`, sempre com arquivo).
const basics = [...catalog.matchAll(/\{ id: "([a-z]+)", label: "([^"]+)"/g)].map((m) => ({ id: m[1], label: m[2], earned: false }));
const earned = [...catalog.matchAll(/earned\(\s*"([a-z0-9]+)",\s*"([^"]+)"/g)].map((m) => ({ id: m[1], label: m[2], earned: true }));
const ids = [...basics, ...earned];
if (ids.length === 0) {
  console.error("Não achei a lista de sons em lib/soundboard/catalog.ts.");
  process.exit(1);
}

const tmp = await mkdtemp(path.join(os.tmpdir(), "sb-"));
await writeFile(path.join(tmp, "package.json"), '{"type":"module"}');
const js = ts.transpileModule(await readFile(path.join(lib, "files.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
await writeFile(path.join(tmp, "files.js"), js);
const { checkSoundFile, SOUND_FILE_LIMITS } = await import(pathToFileURL(path.join(tmp, "files.js")).href);

const REASONS = {
  empty: "arquivo vazio",
  "too-big": `maior que ${SOUND_FILE_LIMITS.maxBytes / 1024} KB`,
  "bad-type": "não é um MP3 ou OGG de verdade (ou a extensão não combina com o conteúdo)",
  unreadable: "não consegui ler a duração (arquivo estragado?)",
  "too-long": `mais comprido que ${SOUND_FILE_LIMITS.maxSeconds} s`,
};

let names = [];
try {
  names = (await readdir(dir)).filter((n) => !/^(leia-me|readme|creditos|créditos)/i.test(n) && !n.startsWith("."));
} catch {
  // pasta ainda não existe
}

const problems = [];
const withFile = new Set();
for (const name of names.sort()) {
  const ext = path.extname(name).slice(1).toLowerCase();
  const id = path.basename(name, path.extname(name));
  if (!SOUND_FILE_LIMITS.kinds.includes(ext)) {
    problems.push(`${name}: formato .${ext || "?"} não aceito (use .mp3 ou .ogg)`);
    continue;
  }
  if (!ids.some((s) => s.id === id)) {
    problems.push(`${name}: não existe som com o id "${id}" (ids: ${ids.map((s) => s.id).join(", ")})`);
    continue;
  }
  if (withFile.has(id)) problems.push(`${name}: já existe outro arquivo para "${id}" (fica só um por som)`);
  const result = checkSoundFile(new Uint8Array(await readFile(path.join(dir, name))), ext);
  if (!result.ok) problems.push(`${name}: ${REASONS[result.reason]}${result.seconds ? ` (${result.seconds.toFixed(1)} s)` : ""}`);
  else {
    withFile.add(id);
    console.log(`  ok  ${name}  ${result.seconds.toFixed(2)} s`);
  }
}

const missing = ids.filter((s) => !withFile.has(s.id));
const missingBasic = missing.filter((s) => !s.earned);
if (missingBasic.length > 0) console.log(`Sem arquivo (toca o sintetizado): ${missingBasic.map((s) => `${s.id} (${s.label})`).join(", ")}`);
// Som de conquista não tem versão sintetizada: sem o arquivo ele ficaria mudo.
for (const s of missing.filter((x) => x.earned)) problems.push(`${s.id}.mp3: falta o arquivo do som de conquista "${s.label}" (sem ele o som fica mudo)`);
console.log(`${withFile.size} de ${ids.length} sons com arquivo.`);
if (problems.length > 0) {
  console.error("\nProblemas:");
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
