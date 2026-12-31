import "dotenv/config";
import { createHash } from "node:crypto";
import path from "node:path";
import type { MailConfig } from "../mail/mailer.js";
import type { SmsConfig } from "../mail/sms.js";
import { parseAndroidFingerprints, parseAndroidPackage } from "./assetlinks.js";
import { parseApnsConfig, type ApnsConfig } from "../push/apns.js";
import { parseFcmServiceAccount, type FcmConfig } from "../push/fcm.js";
import { readMediaLimits } from "../chat/media.js";
import { parseDownloadUrl } from "./downloads.js";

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

/**
 * Endereço do Postgres (opcional). Aceita também o comando inteiro que o painel do Neon mostra
 * (`psql 'postgresql://...'`): pegamos só o endereço. Nunca imprimimos o valor, pois tem a senha.
 */
function readDatabaseUrl(): string | undefined {
  const raw = clean(process.env.DATABASE_URL);
  if (!raw) return undefined;
  const match = /postgres(?:ql)?:\/\/[^\s'"]+/i.exec(raw);
  if (!match) {
    throw new Error(
      "DATABASE_URL não parece um endereço do Postgres: ele deve começar com postgresql://. Copie de novo a connection string do painel do banco."
    );
  }
  return match[0];
}

/** TWO_FACTOR_KEY: opcional; se definida, precisa ter 16 caracteres ou mais (nunca imprimimos o valor). */
function readTwoFactorKey(): string | undefined {
  const raw = clean(process.env.TWO_FACTOR_KEY);
  if (!raw) return undefined;
  if (raw.length < 16) throw new Error("TWO_FACTOR_KEY precisa ter pelo menos 16 caracteres (ou apague a variável).");
  return raw;
}

/**
 * Chaves do aviso com o app fechado (Web Push). Opcional: sem VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY o app funciona igual, só
 * não avisa com o app fechado. Gere o par com `npm run vapid:generate`. VAPID_SUBJECT = "mailto:voce@exemplo.com" (opcional).
 */
function readVapid(): { publicKey: string; privateKey: string; subject: string } | undefined {
  const publicKey = clean(process.env.VAPID_PUBLIC_KEY);
  const privateKey = clean(process.env.VAPID_PRIVATE_KEY);
  if (!publicKey && !privateKey) return undefined;
  if (!publicKey || !privateKey) throw new Error("Defina VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY juntas (ou apague as duas).");
  return { publicKey, privateKey, subject: clean(process.env.VAPID_SUBJECT) || "mailto:admin@example.com" };
}

/**
 * Aviso com o app Android fechado por FCM (HTTP v1). Opcional: FCM_SERVICE_ACCOUNT_JSON = o arquivo JSON da conta de serviço do
 * Firebase, em base64 (`base64 -w0 conta.json`). Sem ela o app Android só avisa com o app aberto. Nunca imprimimos o valor.
 */
function readFcm(): FcmConfig | undefined {
  const raw = clean(process.env.FCM_SERVICE_ACCOUNT_JSON);
  return raw ? parseFcmServiceAccount(raw) : undefined;
}

/**
 * Aviso para um app iOS nativo por APNs (ainda não existe app iOS; o PWA do iPhone usa Web Push). Opcional: as quatro variáveis
 * APNS_KEY_ID, APNS_TEAM_ID, APNS_P8_BASE64 e APNS_BUNDLE_ID juntas (APNS_PRODUCTION=true para produção, senão sandbox).
 */
function readApns(): ApnsConfig | undefined {
  const keyId = clean(process.env.APNS_KEY_ID);
  const teamId = clean(process.env.APNS_TEAM_ID);
  const p8Base64 = clean(process.env.APNS_P8_BASE64);
  const bundleId = clean(process.env.APNS_BUNDLE_ID);
  if (!keyId && !teamId && !p8Base64 && !bundleId) return undefined;
  if (!keyId || !teamId || !p8Base64 || !bundleId) throw new Error("Defina APNS_KEY_ID, APNS_TEAM_ID, APNS_P8_BASE64 e APNS_BUNDLE_ID juntas (ou apague todas).");
  return parseApnsConfig({ keyId, teamId, p8Base64, bundleId, production: clean(process.env.APNS_PRODUCTION) });
}

/** Configuração de e-mail (códigos de confirmação e recuperação de senha). Tudo opcional. */
function readMailConfig(): MailConfig {
  const host = clean(process.env.SMTP_HOST);
  const port = Number(clean(process.env.SMTP_PORT) ?? 587) || 587;
  const secureRaw = clean(process.env.SMTP_SECURE)?.toLowerCase();
  return {
    resendApiKey: clean(process.env.RESEND_API_KEY) || undefined,
    from: clean(process.env.MAIL_FROM) || undefined,
    smtp: host
      ? {
          host,
          port,
          // Porta 465 = TLS direto; qualquer outra sobe para TLS com STARTTLS. SMTP_SECURE=true/false força.
          secure: secureRaw ? secureRaw === "true" || secureRaw === "1" : port === 465,
          user: clean(process.env.SMTP_USER) || undefined,
          pass: clean(process.env.SMTP_PASS) || undefined,
        }
      : undefined,
  };
}

/** Configuração de SMS (Twilio). Tudo opcional. */
function readSmsConfig(): SmsConfig {
  return {
    twilioAccountSid: clean(process.env.TWILIO_ACCOUNT_SID) || undefined,
    twilioAuthToken: clean(process.env.TWILIO_AUTH_TOKEN) || undefined,
    twilioFrom: clean(process.env.TWILIO_FROM) || undefined,
    twilioMessagingServiceSid: clean(process.env.TWILIO_MESSAGING_SERVICE_SID) || undefined,
  };
}

/**
 * Observabilidade (tudo opcional): LOG_LEVEL (debug|info|warn|error, padrão info), LOG_FORMAT (json|pretty; padrão json em
 * produção e pretty no resto), METRICS_TOKEN (16+ caracteres; liga o GET /metrics, que só abre com esse token) e
 * ERROR_WEBHOOK_URL (https; webhook do Discord ou do Slack que recebe um resumo dos erros). Nunca imprimimos os valores.
 */
function readObservability(): { logLevel: "debug" | "info" | "warn" | "error"; logFormat: "json" | "pretty"; metricsToken?: string; errorWebhookUrl?: string } {
  const level = clean(process.env.LOG_LEVEL)?.toLowerCase();
  const logLevel = level === "debug" || level === "info" || level === "warn" || level === "error" ? level : "info";
  const fmt = clean(process.env.LOG_FORMAT)?.toLowerCase();
  const logFormat = fmt === "json" || fmt === "pretty" ? fmt : process.env.NODE_ENV === "production" ? "json" : "pretty";
  const metricsToken = clean(process.env.METRICS_TOKEN);
  if (metricsToken && metricsToken.length < 16) throw new Error("METRICS_TOKEN precisa ter pelo menos 16 caracteres (ou apague a variável).");
  const errorWebhookUrl = parseDownloadUrl(process.env.ERROR_WEBHOOK_URL) ?? undefined;
  return { logLevel, logFormat, metricsToken, errorWebhookUrl };
}

export const env = {
  livekitUrl: required("LIVEKIT_URL"),
  livekitApiKey: required("LIVEKIT_API_KEY"),
  livekitApiSecret: required("LIVEKIT_API_SECRET"),
  port: Number(process.env.PORT ?? 3001),
  // Opcional. Link (https) do instalador do app de computador, ex.: o .exe numa Release do GitHub. O site mostra o botão "Baixar".
  desktopDownloadUrl: parseDownloadUrl(process.env.DESKTOP_DOWNLOAD_URL),
  // Opcional. Link (https) do app Android (.apk), ex.: numa Release do GitHub. O site mostra o botão "Baixar o app Android".
  androidDownloadUrl: parseDownloadUrl(process.env.ANDROID_DOWNLOAD_URL),
  // Opcionais, só para o app Android abrir em tela cheia, sem barra de endereço (veja config/assetlinks.ts).
  androidPackage: parseAndroidPackage(process.env.ANDROID_PACKAGE),
  androidFingerprints: parseAndroidFingerprints(process.env.ANDROID_SHA256_FINGERPRINTS),
  clientOrigins: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Pasta onde ficam contas e sessões (db.json). Padrão: "data" dentro de server/.
  dataDir: path.resolve(process.env.DATA_DIR?.trim() || "data"),
  // Postgres (ex.: Neon). Se definido, contas, grupos, convites e fotos ficam no banco e não se perdem
  // quando o servidor reinicia. Sem ele, tudo fica em arquivos dentro de DATA_DIR.
  databaseUrl: readDatabaseUrl(),
  // Quantos proxies existem na frente do servidor (Render = 1). Necessário para o limite de tentativas
  // enxergar o IP real de cada pessoa. Deixe 0 ao rodar localmente.
  trustProxy: Number(process.env.TRUST_PROXY ?? 0) || 0,
  // Fotos e vídeos do chat: CHAT_IMAGE_MAX_MB (8), CHAT_VIDEO_MAX_MB (25), CHAT_MEDIA_TOTAL_MB (300) e CHAT_MEDIA_RETENTION_DAYS (30; 0 = nunca apagar).
  chatMedia: readMediaLimits(),
  mail: readMailConfig(),
  sms: readSmsConfig(),
  // Segredo que protege os códigos enviados por e-mail (HMAC). Sem AUTH_CODE_SECRET, derivamos um da chave do LiveKit.
  // Chave opcional que cifra, no banco, o segredo da verificação em duas etapas (TWO_FACTOR_KEY, 16+ caracteres). Defina ANTES de
  // as pessoas ligarem o 2FA e nunca a troque: segredos cifrados com uma chave só abrem com ela.
  twoFactorKey: readTwoFactorKey(),
  observability: readObservability(),
  vapid: readVapid(),
  fcm: readFcm(),
  apns: readApns(),
  authCodeSecret:
    clean(process.env.AUTH_CODE_SECRET) ||
    createHash("sha256").update(`sirius-auth-codes:${required("LIVEKIT_API_SECRET")}`).digest("hex"),
};
