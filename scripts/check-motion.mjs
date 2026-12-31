// Confere as regras de movimento do app (npm run check:motion). Sem dependências.
// 1) Toda peça animada leva a classe "marcadora" que o modo desempenho, "reduzir animações" e prefers-reduced-motion desligam.
// 2) Rolagem com `behavior: "smooth"` passa por uiMotionEnabled() (lib/motion/ui.ts).
// 3) Nada de `animation:` ou `animate-*` do Tailwind solto no código (exceto a estrela, que tem regra própria).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const SRC = path.join(process.cwd(), "client", "src");
const FAMILIES = [
  { name: "banner", animated: /\bbn-(twinkle|shake|orbit|breathe|wave|ring|comet|sheen)\b/, marker: "bn-anim" },
  { name: "moldura", animated: /\bfx-(spin|breathe|twinkle|ripple)\b/, marker: "fx-anim" },
  { name: "céu do tema", animated: /\bsky-(meteor|cloud)\b/, marker: "sky-anim" },
  { name: "figurinha", animated: /\bstk-(glow|body|ring|band|spark|img)\b/, marker: "stk-m" },
  { name: "conquista", animated: /\bach-(shine|piece)\b/, marker: "ach-anim" },
];

const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(tsx?)$/.test(e.name)) files.push(p);
  }
})(SRC);

const problems = [];
for (const file of files) {
  const rel = path.relative(process.cwd(), file);
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // comentário
    for (const f of FAMILIES) {
      if (f.animated.test(line) && !line.includes(f.marker) && /class(Name)?=|className/.test(line)) problems.push(`${rel}:${i + 1}: peça animada (${f.name}) sem a classe ${f.marker}`);
    }
    if (/behavior:\s*"smooth"/.test(line) && !/uiMotionEnabled/.test(line)) problems.push(`${rel}:${i + 1}: rolagem "smooth" sem uiMotionEnabled()`);
    if (/\banimate-(spin|pulse|bounce|ping)\b/.test(line)) problems.push(`${rel}:${i + 1}: animate-* do Tailwind (use uma classe com marcador e regra em styles/index.css)`);
  });
}

if (problems.length) {
  console.error("Movimento fora das regras:\n" + problems.map((p) => "  " + p).join("\n"));
  process.exit(1);
}
console.log(`Movimento ok (${files.length} arquivos conferidos).`);
