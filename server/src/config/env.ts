import "dotenv/config";
import path from "node:path";

/** Tira espaços e aspas que sobram quando alguém cola o valor num painel (ex.: "abc" em vez de abc). */
function clean(value: string | undefined): string | undefined {
  return value?.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
}

function required(name: string): string {
  const value = clean(process.env[name]);
  if (!value) {
    throw new Error(
      `Variável de ambiente ${name} não definida. Copie server/.env.example para server/.env e preencha.`
    );
  }
  return value;
}

export const env = {
  livekitUrl: required("LIVEKIT_URL"),
  livekitApiKey: required("LIVEKIT_API_KEY"),
  livekitApiSecret: required("LIVEKIT_API_SECRET"),
  port: Number(process.env.PORT ?? 3001),
  // Opcional. Se definido, vira o "código de cadastro": é exigido para criar conta ou entrar como convidado.
  accessCode: process.env.ACCESS_CODE?.trim() || undefined,
  clientOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Pasta onde ficam contas e sessões (db.json). Padrão: "data" dentro de server/.
  dataDir: path.resolve(process.env.DATA_DIR?.trim() || "data"),
  // Quantos proxies existem na frente do servidor (Render = 1). Necessário para o limite de tentativas
  // enxergar o IP real de cada pessoa. Deixe 0 ao rodar localmente.
  trustProxy: Number(process.env.TRUST_PROXY ?? 0) || 0,
};
