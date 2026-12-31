import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { httpDuration, httpInFlight, httpRequests, registry } from "./metrics.js";
import { logger, runWithRequest } from "./logger.js";

/** Aceita o X-Request-Id que veio de fora só se for simples (letras, números, - _ . e até 64); senão gera um. */
export function safeRequestId(header: string | string[] | undefined): string {
  const raw = Array.isArray(header) ? header[0] : header;
  return raw && /^[A-Za-z0-9._-]{8,64}$/.test(raw) ? raw : randomUUID();
}

/** O nome da rota SEM valores soltos (ex.: /api/chat/:canal/messages), para as métricas não ganharem uma série por id. */
export function routeLabel(req: Request, status: number): string {
  const route = req.route as { path?: unknown } | undefined;
  if (route && typeof route.path === "string") return `${req.baseUrl}${route.path === "/" ? "" : route.path}` || "/";
  if (req.path.startsWith("/api")) return status === 404 ? "/api/(não encontrada)" : `${req.baseUrl || "/api"}/(sem rota)`;
  return "site";
}

const QUIET = new Set(["/api/health", "/healthz", "/readyz", "/metrics"]);
const SLOW_MS = 2000;

/**
 * Para cada pedido: id (X-Request-Id), contexto de log, métricas (total, duração, em andamento) e uma linha de acesso
 * para /api (nível info; 5xx = error; lento = warn). Não loga o caminho completo nem o IP: só o nome da rota.
 */
export function observeRequests(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestId = safeRequestId(req.headers["x-request-id"]);
    res.setHeader("X-Request-Id", requestId);
    const started = process.hrtime.bigint();
    httpInFlight.inc();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      httpInFlight.dec();
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      const status = res.statusCode;
      const route = routeLabel(req, status);
      const method = req.method;
      httpRequests.inc({ method, route, status: String(status) });
      // Conexões de tempo real (SSE) ficam abertas por horas: não entram no histograma de tempo.
      if (!route.endsWith("/stream")) httpDuration.observe({ method, route }, seconds);
      if (!req.path.startsWith("/api") || QUIET.has(req.path)) return;
      const ms = Math.round(seconds * 1000);
      const fields = { requestId, method, route, status, ms };
      if (status >= 500) logger.error("pedido com erro", fields);
      else if (ms >= SLOW_MS && !route.endsWith("/stream")) logger.warn("pedido lento", fields);
      else logger.info("pedido", fields);
    };
    res.on("finish", finish);
    res.on("close", finish);
    runWithRequest({ requestId }, () => next());
  };
}

function sameToken(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** GET /metrics: só com `Authorization: Bearer <METRICS_TOKEN>`. Sem METRICS_TOKEN configurado, a rota nem existe (404). */
export function metricsHandler(token: string | undefined): RequestHandler {
  return (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!token) {
      res.status(404).type("text/plain").send("Não encontrado.");
      return;
    }
    const header = req.headers.authorization ?? "";
    const given = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!given || !sameToken(given, token)) {
      res.setHeader("WWW-Authenticate", 'Bearer realm="metrics"');
      res.status(401).type("text/plain").send("Não autorizado.");
      return;
    }
    res.type("text/plain; version=0.0.4; charset=utf-8").send(registry.render());
  };
}

export interface HealthDeps {
  /** Confere o banco (ex.: `select 1`). Rejeitar = não está pronto. */
  ping: () => Promise<void>;
  /** false depois do SIGTERM: o balanceador para de mandar pedidos novos. */
  isReady: () => boolean;
}

/** /healthz (vivo: responde se o processo roda) e /readyz (pronto: banco ok e não está encerrando). Sem dados sensíveis. */
export function healthHandlers(deps: HealthDeps): { live: RequestHandler; ready: RequestHandler } {
  return {
    live: (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json({ ok: true, uptime: Math.round(process.uptime()) });
    },
    ready: async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      if (!deps.isReady()) {
        res.status(503).json({ ok: false, checks: { shutdown: "encerrando" } });
        return;
      }
      try {
        await Promise.race([deps.ping(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 2000).unref())]);
        res.json({ ok: true, checks: { db: "ok" } });
      } catch {
        res.status(503).json({ ok: false, checks: { db: "falhou" } });
      }
    },
  };
}
