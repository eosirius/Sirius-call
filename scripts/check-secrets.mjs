// Procura segredos esquecidos nos arquivos do projeto ANTES de você dar push (npm run check:secrets).
// Sem dependências. Não imprime o segredo inteiro, só o arquivo, a linha e o tipo.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", "release", "data", ".gradle", ".idea"]);
const SKIP_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".svg", ".mp4", ".webm", ".zip", ".apk", ".jar", ".wasm", ".woff", ".woff2", ".lock"]);

const RULES = [
  { name: "endereço de banco com senha (postgres://usuario:senha@...)", re: /postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]{3,}@/i, ignore: /(usuario|user|seu_?usuario|senha|password|xxx|\*\*\*|\.\.\.)/i },
  { name: "chave privada", re: /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/ },
  { name: "FCM_SERVICE_ACCOUNT_JSON com valor", re: /FCM_SERVICE_ACCOUNT_JSON\s*=\s*["']?[A-Za-z0-9+/=]{80,}/ },
  { name: "APNS_P8_BASE64 com valor", re: /APNS_P8_BASE64\s*=\s*["']?[A-Za-z0-9+/=]{80,}/ },
  { name: "VAPID_PRIVATE_KEY com valor", re: /VAPID_PRIVATE_KEY\s*=\s*["']?[A-Za-z0-9_-]{40,}/ },
  { name: "TWO_FACTOR_KEY com valor", re: /TWO_FACTOR_KEY\s*=\s*["']?[^\s"']{16,}/ },
  { name: "LIVEKIT_API_SECRET com valor", re: /LIVEKIT_API_SECRET\s*=\s*["']?[A-Za-z0-9]{20,}/ },
  { name: "chave da AWS", re: /AKIA[0-9A-Z]{16}/ },
  { name: "token do GitHub", re: /gh[pousr]_[A-Za-z0-9]{30,}/ },
  { name: "chave sk-... (API de IA ou pagamento)", re: /\bsk-[A-Za-z0-9_-]{24,}/ },
  { name: "senha ou segredo escrito no código", re: /(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{16,}["']/i, ignore: /(process\.env|import\.meta|example|exemplo|placeholder)/i },
];

const found = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name));
      continue;
    }
    const file = path.join(dir, entry.name);
    if (SKIP_EXT.has(path.extname(entry.name).toLowerCase()) || statSync(file).size > 1_000_000) continue;
    // O .env de verdade nunca deveria existir no que vai para o Git.
    const rel = path.relative(ROOT, file);
    if (/^(?:.*\/)?\.env(?:\.(?!example$).+)?$/.test(rel)) found.push(`${rel}: arquivo .env (confira se está no .gitignore e NÃO foi enviado ao GitHub)`);
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (line.includes("segredo-falso")) return; // valor de mentira de teste, marcado de propósito na própria linha
      for (const rule of RULES) if (rule.re.test(line) && !(rule.ignore && rule.ignore.test(line))) found.push(`${rel}:${i + 1}: ${rule.name}`);
    });
  }
}
walk(ROOT);

if (found.length === 0) {
  console.log("Nenhum segredo encontrado.");
} else {
  console.error("Possíveis segredos:\n" + found.map((f) => "  - " + f).join("\n"));
  console.error("\nSe algum for real: tire do arquivo, GIRE a chave no painel do serviço (a antiga continua no histórico do Git) e use variáveis de ambiente.");
  process.exitCode = 1;
}
