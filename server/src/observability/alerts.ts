import { appErrors } from "./metrics.js";
import { currentRequestId, logger } from "./logger.js";
import { redactText } from "./redact.js";

// Aviso de erro sem serviço externo: além do log e da métrica, se ERROR_WEBHOOK_URL existir (https; serve o webhook do Discord
// ou do Slack), manda um resumo curto do erro. Com limite (1 aviso igual por minuto, 10 por hora) para um erro em laço não
// virar enxurrada. Nunca lança erro e nunca manda dados de pessoas: só tipo do erro, mensagem e pilha já limpas de segredos.

interface AlertConfig {
  webhookUrl?: string;
  service: string;
}

let config: AlertConfig = { service: "sirius-call" };
const lastByFingerprint = new Map<string, number>();
let hourStart = 0;
let sentThisHour = 0;
const SAME_ERROR_MS = 60_000;
const MAX_PER_HOUR = 10;

export function configureAlerts(next: AlertConfig): void {
  config = next;
}

export interface ErrorContext {
  kind: "http" | "uncaught" | "rejection" | "other";
  route?: string;
  method?: string;
}

/** Pode mandar este aviso agora? (limites por erro igual e por hora). Exposta para o teste. */
export function allowAlert(fingerprint: string, now: number): boolean {
  if (now - hourStart >= 3_600_000) {
    hourStart = now;
    sentThisHour = 0;
  }
  if (sentThisHour >= MAX_PER_HOUR) return false;
  const last = lastByFingerprint.get(fingerprint) ?? 0;
  if (now - last < SAME_ERROR_MS) return false;
  if (lastByFingerprint.size > 200) lastByFingerprint.clear();
  lastByFingerprint.set(fingerprint, now);
  sentThisHour += 1;
  return true;
}

export function resetAlertLimits(): void {
  lastByFingerprint.clear();
  hourStart = 0;
  sentThisHour = 0;
}

function describe(err: unknown): { name: string; message: string; stack: string } {
  if (err instanceof Error) return { name: err.name, message: redactText(err.message), stack: redactText(err.stack ?? "") };
  return { name: "Erro", message: redactText(String(err)), stack: "" };
}

/** Registra o erro (log + métrica) e, se configurado, avisa pelo webhook. Nunca lança. */
export async function reportError(err: unknown, ctx: ErrorContext): Promise<void> {
  try {
    const { name, message, stack } = describe(err);
    appErrors.inc({ kind: ctx.kind });
    logger.error(`${name}: ${message}`, { kind: ctx.kind, route: ctx.route, method: ctx.method, stack });
    if (!config.webhookUrl) return;
    if (!allowAlert(`${ctx.kind}:${name}:${message.slice(0, 80)}`, Date.now())) return;
    const rid = currentRequestId();
    const where = ctx.route ? ` em ${ctx.method ?? ""} ${ctx.route}` : "";
    const text = `🚨 ${config.service}: ${name}${where}\n${message}${rid ? `\nrequestId: ${rid}` : ""}\n${stack.split("\n").slice(0, 6).join("\n")}`.slice(0, 1800);
    // "content" é o campo do Discord, "text" o do Slack: mandar os dois funciona nos dois.
    await fetch(config.webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: text, text }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // O aviso nunca pode derrubar o servidor.
  }
}

/**
 * Pega o que escapou de tudo: promessa recusada sem tratamento (registra e segue) e exceção não tratada (registra e sai com
 * código 1, para o Render reiniciar o serviço limpo; `beforeExit` termina as gravações pendentes).
 */
export function installProcessHandlers(beforeExit: () => Promise<void>): void {
  process.on("unhandledRejection", (reason) => {
    void reportError(reason, { kind: "rejection" });
  });
  process.on("uncaughtException", (err) => {
    void reportError(err, { kind: "uncaught" }).finally(() => {
      const t = setTimeout(() => process.exit(1), 5000);
      t.unref();
      void beforeExit().finally(() => process.exit(1));
    });
  });
}
