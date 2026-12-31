// Tira segredos de textos e objetos ANTES de irem para o log, para o /metrics ou para o aviso de erro.
// Regra do projeto: nunca imprimir DATABASE_URL, chaves do LiveKit, FCM, APNs, tokens ou senhas. Aqui fica a última rede de segurança.

const TEXT_RULES: [RegExp, string][] = [
  [/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgres://[redigido]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [redigido]"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[chave privada redigida]"],
  [/\b(password|passwd|senha|secret|token|api[_-]?key|authorization)(["']?\s*[:=]\s*["']?)[^\s"',;&]+/gi, "$1$2[redigido]"],
  // Variáveis de ambiente coladas em mensagens (LIVEKIT_API_SECRET=..., TWO_FACTOR_KEY=..., FCM_SERVICE_ACCOUNT_JSON=..., DATABASE_URL=...).
  [/\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_(?:SECRET|TOKEN|KEY|PASSWORD|JSON|BASE64|URL))(\s*=\s*)[^\s]+/g, "$1$2[redigido]"],
];

/** Tira segredos conhecidos de um texto. */
export function redactText(text: string): string {
  let out = text;
  for (const [re, to] of TEXT_RULES) out = out.replace(re, to);
  return out;
}

const SENSITIVE_KEY = /pass|secret|token|authorization|cookie|api[-_]?key|private|credential|^code$|otp|totp/i;

/** Copia um valor trocando por "[redigido]" tudo que está sob um nome de campo sensível (até 4 níveis) e limpando os textos. */
export function redactValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return redactText(value);
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Error) return { name: value.name, message: redactText(value.message), stack: value.stack ? redactText(value.stack) : undefined };
  if (depth >= 4) return "[fundo demais]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redactValue(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_KEY.test(key) ? "[redigido]" : redactValue(v, depth + 1);
  }
  return out;
}
