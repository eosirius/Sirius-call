import { AsyncLocalStorage } from "node:async_hooks";
import { format } from "node:util";
import { redactText, redactValue } from "./redact.js";

// Log estruturado, sem dependências. Em produção (ou LOG_FORMAT=json) cada linha é um JSON ("time", "level", "msg", "requestId"...),
// pronto para o Render, o Grafana Loki, o Datadog etc. Em desenvolvimento (LOG_FORMAT=pretty) fica legível. Os `console.log/warn/error`
// espalhados pelo servidor passam pela mesma saída (installConsoleBridge), então todo o log ganha formato, nível e requestId.

export type Level = "debug" | "info" | "warn" | "error";
const RANK: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

export interface LogConfig {
  level: Level;
  format: "json" | "pretty";
}

let config: LogConfig = { level: "info", format: "pretty" };

export function configureLogging(next: LogConfig): void {
  config = next;
}

export function getLogConfig(): LogConfig {
  return config;
}

export interface RequestContext {
  requestId: string;
}

const als = new AsyncLocalStorage<RequestContext>();

/** Roda `fn` com o id do pedido valendo para tudo o que ele chamar (inclusive depois de await). */
export function runWithRequest<T>(ctx: RequestContext, fn: () => T): T {
  return als.run(ctx, fn);
}

export function currentRequestId(): string | undefined {
  return als.getStore()?.requestId;
}

// Guarda a saída original (antes da ponte do console) para nunca entrar em laço.
const original = {
  log: console.log.bind(console),
  warn: console.warn.bind(console),
  error: console.error.bind(console),
};

function emit(level: Level, msg: string, fields?: Record<string, unknown>): void {
  if (RANK[level] < RANK[config.level]) return;
  const requestId = currentRequestId();
  const safeMsg = redactText(msg);
  const safeFields = fields ? (redactValue(fields) as Record<string, unknown>) : undefined;
  if (config.format === "json") {
    const line = JSON.stringify({ time: new Date().toISOString(), level, msg: safeMsg, ...(requestId ? { requestId } : {}), ...safeFields });
    (level === "error" ? process.stderr : process.stdout).write(line + "\n");
    return;
  }
  const extra = safeFields && Object.keys(safeFields).length ? " " + JSON.stringify(safeFields) : "";
  const tag = requestId ? ` [${requestId.slice(0, 8)}]` : "";
  const text = `${level.toUpperCase().padEnd(5)}${tag} ${safeMsg}${extra}`;
  (level === "error" ? original.error : level === "warn" ? original.warn : original.log)(text);
}

export const logger = {
  debug: (msg: string, fields?: Record<string, unknown>) => emit("debug", msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => emit("info", msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => emit("warn", msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => emit("error", msg, fields),
};

/**
 * Faz `console.log/warn/error` virarem linhas JSON com nível e requestId (só no formato json; no pretty o console fica como sempre).
 * Erros passados como argumento viram a pilha de texto. Tudo passa por redactText.
 */
export function installConsoleBridge(): void {
  if (config.format !== "json") return;
  const toMessage = (args: unknown[]) => format(...args.map((a) => (a instanceof Error ? a.stack ?? a.message : a)));
  console.log = (...args: unknown[]) => emit("info", toMessage(args));
  console.info = (...args: unknown[]) => emit("info", toMessage(args));
  console.debug = (...args: unknown[]) => emit("debug", toMessage(args));
  console.warn = (...args: unknown[]) => emit("warn", toMessage(args));
  console.error = (...args: unknown[]) => emit("error", toMessage(args));
}
