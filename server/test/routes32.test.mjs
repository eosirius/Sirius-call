import assert from "node:assert/strict";
import http from "node:http";
import { EventEmitter } from "node:events";

const { redactText, redactValue } = await import("../.test-build/observability/redact.js");
const M = await import("../.test-build/observability/metrics.js");
const L = await import("../.test-build/observability/logger.js");
const A = await import("../.test-build/observability/alerts.js");
const H = await import("../.test-build/observability/http.js");

// ---- redação
assert.equal(redactText("conectar em postgresql://neondb_owner:abc123@host/db?sslmode=require ok"), "conectar em postgres://[redigido] ok"); // segredo-falso
assert.ok(!redactText("Authorization: Bearer abcDEF123456789xyz").includes("abcDEF"));
assert.ok(!redactText("falhou token=supersecreto123 fim").includes("supersecreto"));
assert.ok(!redactText("LIVEKIT_API_SECRET=abcdefghijklmnop1234").includes("abcdefghij")); // segredo-falso
assert.ok(!redactText("-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY-----").includes("MIIabc")); // segredo-falso
assert.equal(redactText("Conquistas: tudo certo"), "Conquistas: tudo certo");
const rv = redactValue({ user: "ana", password: "x", nested: { token: "t", ok: 1, list: [{ apiKey: "k" }] }, code: "123456", msg: "Bearer abcdefghij123" });
assert.equal(rv.password, "[redigido]"); assert.equal(rv.nested.token, "[redigido]"); assert.equal(rv.nested.list[0].apiKey, "[redigido]");
assert.equal(rv.code, "[redigido]"); assert.equal(rv.user, "ana"); assert.equal(rv.nested.ok, 1); assert.ok(!rv.msg.includes("abcdefghij"));

// ---- métricas
const c = new M.Counter("t_total", "ajuda", ["a", "b"]);
c.inc({ a: "x", b: 'y"z\n' }); c.inc({ a: "x", b: 'y"z\n' }, 2);
const out = c.render().join("\n");
assert.ok(out.includes("# TYPE t_total counter"));
assert.ok(out.includes('t_total{a="x",b="y\\"z\\n"} 3'), out);
const many = new M.Counter("m_total", "x", ["id"]); for (let i = 0; i < 1000; i++) many.inc({ id: String(i) });
assert.equal(many.render().length, 2 + 300, "teto de séries");
const h = new M.Histogram("h_seconds", "x", ["r"], [0.1, 1]); h.observe({ r: "a" }, 0.05); h.observe({ r: "a" }, 0.5); h.observe({ r: "a" }, 5);
const ho = h.render().join("\n");
assert.ok(ho.includes('h_seconds_bucket{r="a",le="0.1"} 1')); assert.ok(ho.includes('h_seconds_bucket{r="a",le="1"} 2'));
assert.ok(ho.includes('h_seconds_bucket{r="a",le="+Inf"} 3')); assert.ok(ho.includes('h_seconds_count{r="a"} 3')); assert.ok(ho.includes('h_seconds_sum{r="a"} 5.55'));
const g = new M.Gauge("g", "x", () => 7); assert.ok(g.render().join("\n").includes("g 7"));
const text = M.registry.render();
for (const name of ["sirius_http_requests_in_flight", "sirius_process_uptime_seconds", "sirius_process_resident_memory_bytes", "sirius_eventloop_lag_p99_seconds"]) assert.ok(text.includes(name), name);
M.addGauge("sirius_sse_connections", "x", () => 3); assert.ok(M.registry.render().includes("sirius_sse_connections 3"));

// ---- log (captura a saída)
const lines = [];
const realOut = process.stdout.write.bind(process.stdout), realErr = process.stderr.write.bind(process.stderr);
const cap = (chunk) => { for (const l of String(chunk).split("\n").filter(Boolean)) lines.push(l); return true; };
const capture = () => { process.stdout.write = cap; process.stderr.write = cap; };
const release = () => { process.stdout.write = realOut; process.stderr.write = realErr; };
L.configureLogging({ level: "info", format: "json" });
capture();
L.logger.info("oi", { token: "segredo", n: 1 }); L.logger.debug("escondido"); L.logger.error("ruim");
L.runWithRequest({ requestId: "abc-12345678" }, () => L.logger.warn("com id"));
release();
let parsed = lines.map((l) => JSON.parse(l));
assert.equal(parsed.length, 3, "debug filtrado");
assert.equal(parsed[0].msg, "oi"); assert.equal(parsed[0].token, "[redigido]"); assert.equal(parsed[0].n, 1); assert.equal(parsed[0].level, "info"); assert.ok(Date.parse(parsed[0].time));
assert.equal(parsed[2].requestId, "abc-12345678");
// ponte do console
lines.length = 0; L.installConsoleBridge(); capture();
console.log("Servidor rodando", { a: 1 }); console.warn("aviso postgres://u:p@h/d"); console.error("falha", new Error("boom"));
release();
parsed = lines.map((l) => JSON.parse(l));
assert.equal(parsed[0].level, "info"); assert.ok(parsed[0].msg.startsWith("Servidor rodando"));
assert.equal(parsed[1].level, "warn"); assert.ok(!parsed[1].msg.includes("u:p@"));
assert.equal(parsed[2].level, "error"); assert.ok(parsed[2].msg.includes("boom"));

setInterval(() => {}, 1000); // mantém o processo vivo (os temporizadores do servidor são unref)
// ---- HTTP (req/res de mentira: o express do ambiente de teste é um stub; aqui valem as funções puras)
A.configureAlerts({ service: "teste" });
class FakeRes extends EventEmitter {
  constructor() { super(); this.statusCode = 200; this.headers = {}; this.body = undefined; }
  setHeader(k, v) { this.headers[k.toLowerCase()] = v; }
  status(n) { this.statusCode = n; return this; }
  type(t) { this.headers["content-type"] = t; return this; }
  json(o) { this.body = o; this.emit("finish"); return this; }
  send(b) { this.body = b; this.emit("finish"); return this; }
  end() { this.emit("finish"); }
}
const mkReq = (path, { route, baseUrl = "", headers = {}, method = "GET" } = {}) => ({ path, baseUrl, method, headers, route: route ? { path: route } : undefined });
const obs = H.observeRequests();
/** Passa o pedido pelo observador e roda `handler` dentro dele; `handler` termina a resposta. */
const serve = (req, handler) => { const res = new FakeRes(); return new Promise((resolve) => { obs(req, res, () => { Promise.resolve(handler(res)).then(() => setTimeout(() => resolve(res), 5)); }); }); };

lines.length = 0; capture();
const r1 = await serve(mkReq("/api/ok", { route: "/ok", baseUrl: "/api" }), (res) => res.json({ ok: true }));
const r2 = await serve(mkReq("/api/ok", { route: "/ok", baseUrl: "/api", headers: { "x-request-id": "meu-id-valido-123" } }), (res) => res.json({ ok: true }));
const r3 = await serve(mkReq("/api/ok", { route: "/ok", baseUrl: "/api", headers: { "x-request-id": "tem espaço e ç <script>" } }), (res) => res.json({ ok: true }));
await serve(mkReq("/api/item/segredo-id-123", { route: "/item/:id", baseUrl: "/api" }), (res) => res.json({}));
await serve(mkReq("/api/item/outro-id-456", { route: "/item/:id", baseUrl: "/api" }), (res) => res.json({}));
const boomReq = mkReq("/api/boom", { route: "/boom", baseUrl: "/api" });
const rb = await serve(boomReq, async (res) => {
  // o que o tratador central de erros do index.ts faz
  await A.reportError(new Error("falha interna token=abc123def456"), { kind: "http", route: H.routeLabel(boomReq, 500), method: "GET" });
  res.status(500).json({ error: "Erro interno do servidor." });
});
await serve(mkReq("/api/nao-existe", { baseUrl: "/api" }), (res) => res.status(404).json({ error: "x" }));
await serve(mkReq("/api/stream", { route: "/stream", baseUrl: "/api" }), (res) => res.end());
await serve(mkReq("/healthz", { route: "/healthz" }), (res) => res.json({ ok: true }));
await serve(mkReq("/assets/app.js"), (res) => res.send("x"));
release();
assert.equal(r2.headers["x-request-id"], "meu-id-valido-123");
assert.match(r1.headers["x-request-id"], /^[0-9a-f-]{36}$/);
assert.match(r3.headers["x-request-id"], /^[0-9a-f-]{36}$/, "id estranho é trocado");
assert.equal(rb.statusCode, 500);
const logs = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const access = logs.filter((l) => l.msg === "pedido" || l.msg === "pedido com erro");
assert.equal(access.length, 8, "ok x3, item x2, boom, 404 e stream");
assert.ok(access.every((l) => l.requestId && l.route && typeof l.ms === "number" && !("ip" in l)));
assert.ok(!lines.join("\n").includes("segredo-id-123"), "o valor do id não vai para o log");
assert.ok(lines.join("\n").includes("/api/item/:id"));
assert.ok(logs.some((l) => l.msg === "pedido com erro" && l.status === 500));
assert.ok(!logs.some((l) => l.route === "/healthz"), "healthz não entra no log de acesso");
assert.ok(!logs.some((l) => l.route === "site"), "site estático não entra no log de acesso");
const errLog = logs.find((l) => l.level === "error" && String(l.msg).includes("falha interna"));
assert.ok(errLog && !JSON.stringify(errLog).includes("abc123def456"), "segredo no erro é redigido");
assert.equal(errLog.kind, "http"); assert.equal(errLog.route, "/api/boom"); assert.ok(errLog.requestId, "erro leva o requestId");
assert.equal(H.routeLabel(mkReq("/api/x/1", { baseUrl: "/api/x", route: "/" }), 200), "/api/x");
assert.equal(H.routeLabel(mkReq("/x"), 200), "site");
assert.equal(H.safeRequestId(["abc-12345678", "z"]), "abc-12345678");

// ---- /metrics
const get = (handler, headers = {}) => { const res = new FakeRes(); handler({ headers, path: "/metrics" }, res); return res; };
const noToken = get(H.metricsHandler(undefined)); assert.equal(noToken.statusCode, 404, "sem METRICS_TOKEN a rota não existe");
const handlerWith = H.metricsHandler("token-de-teste-1234567");
const m0 = get(handlerWith); assert.equal(m0.statusCode, 401); assert.ok(m0.headers["www-authenticate"]);
assert.equal(get(handlerWith, { authorization: "Bearer errado" }).statusCode, 401);
assert.equal(get(handlerWith, { authorization: "token-de-teste-1234567" }).statusCode, 401, "sem a palavra Bearer");
const m2 = get(handlerWith, { authorization: "Bearer token-de-teste-1234567" });
assert.equal(m2.statusCode, 200); assert.match(m2.headers["content-type"], /text\/plain/); assert.equal(m2.headers["cache-control"], "no-store");
const body = m2.body;
assert.ok(body.includes('sirius_http_requests_total{method="GET",route="/api/ok",status="200"} 3'), body);
assert.ok(body.includes('sirius_http_requests_total{method="GET",route="/api/item/:id",status="200"} 2'));
assert.ok(!body.includes("segredo-id-123") && !body.includes("outro-id-456"), "sem ids nas métricas");
assert.ok(body.includes('sirius_http_requests_total{method="GET",route="/api/boom",status="500"} 1'));
assert.ok(body.includes('sirius_http_requests_total{method="GET",route="/api/(não encontrada)",status="404"} 1'));
assert.ok(body.includes('sirius_http_requests_total{method="GET",route="site",status="200"} 1'));
assert.ok(body.includes('sirius_errors_total{kind="http"} 1'));
assert.ok(body.includes('sirius_http_request_duration_seconds_count{method="GET",route="/api/ok"} 3'));
assert.ok(!body.includes('duration_seconds_count{method="GET",route="/api/stream"}'), "SSE fora do histograma");
assert.ok(body.includes('sirius_http_requests_total{method="GET",route="/api/stream",status="200"} 1'));
assert.ok(body.includes("sirius_http_requests_in_flight 0"), "nada em andamento no fim");
assert.ok(!body.includes("Bearer") && !body.includes("token-de-teste"), "o token não aparece");

// ---- health
let ready = true, dbOk = true;
const hh = H.healthHandlers({ ping: async () => { if (!dbOk) throw new Error("x"); }, isReady: () => ready });
const callReady = async () => { const res = new FakeRes(); await hh.ready({}, res); return res; };
const live = new FakeRes(); hh.live({}, live); assert.equal(live.statusCode, 200); assert.equal(live.body.ok, true);
let rd = await callReady(); assert.equal(rd.statusCode, 200); assert.deepEqual(rd.body, { ok: true, checks: { db: "ok" } });
dbOk = false; rd = await callReady(); assert.equal(rd.statusCode, 503); assert.deepEqual(rd.body, { ok: false, checks: { db: "falhou" } });
dbOk = true; ready = false; rd = await callReady(); assert.equal(rd.statusCode, 503); assert.equal(rd.body.checks.shutdown, "encerrando");
const live2 = new FakeRes(); hh.live({}, live2); assert.equal(live2.statusCode, 200, "vivo mesmo encerrando");
const slow = H.healthHandlers({ ping: () => new Promise(() => {}), isReady: () => true });
const t1 = Date.now(); const rs = new FakeRes(); await slow.ready({}, rs); assert.equal(rs.statusCode, 503); assert.ok(Date.now() - t1 < 3500, "banco travado = 503 em até 2 s");

// ---- alerta por webhook
const posts = [];
const hook = http.createServer((req, res) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => { posts.push(JSON.parse(b)); res.end("ok"); }); });
await new Promise((r) => hook.listen(0, r));
A.configureAlerts({ service: "teste", webhookUrl: `http://127.0.0.1:${hook.address().port}/hook` });
A.resetAlertLimits(); capture();
const e1 = new Error("pagamento falhou password=hunter2hunter2");
await A.reportError(e1, { kind: "http", route: "/api/x", method: "POST" });
await A.reportError(e1, { kind: "http", route: "/api/x", method: "POST" });      // igual: dentro de 1 min, não manda
await A.reportError(new Error("outro erro"), { kind: "other" });
release();
assert.equal(posts.length, 2, "erro igual não repete");
assert.ok(posts[0].content && posts[0].text && posts[0].content === posts[0].text);
assert.ok(!JSON.stringify(posts).includes("hunter2"), "segredo fora do webhook");
assert.ok(posts[0].content.includes("teste") && posts[0].content.includes("/api/x"));
// teto por hora
A.resetAlertLimits(); let allowed = 0; const t0 = Date.now();
for (let i = 0; i < 30; i++) if (A.allowAlert("f" + i, t0)) allowed++;
assert.equal(allowed, 10, "10 por hora");
assert.ok(A.allowAlert("novo", t0 + 3_600_001), "passada 1 hora libera");
// webhook fora do ar não lança
hook.close(); await new Promise((r) => setTimeout(r, 20));
A.resetAlertLimits(); capture();
await A.reportError(new Error("com webhook fora"), { kind: "other" });
release();
A.configureAlerts({ service: "teste" });


// ---- env
process.env.LIVEKIT_URL = "wss://x"; process.env.LIVEKIT_API_KEY = "k"; process.env.LIVEKIT_API_SECRET = "s";
delete process.env.METRICS_TOKEN; delete process.env.ERROR_WEBHOOK_URL; delete process.env.LOG_FORMAT; delete process.env.LOG_LEVEL;
let { env } = await import("../.test-build/config/env.js?a");
assert.deepEqual(env.observability, { logLevel: "info", logFormat: "pretty", metricsToken: undefined, errorWebhookUrl: undefined });
process.env.NODE_ENV = "production"; process.env.LOG_LEVEL = "WARN"; process.env.METRICS_TOKEN = "um-token-com-mais-de-16"; process.env.ERROR_WEBHOOK_URL = "https://discord.com/api/webhooks/1/abc";
({ env } = await import("../.test-build/config/env.js?b"));
assert.equal(env.observability.logFormat, "json"); assert.equal(env.observability.logLevel, "warn");
assert.equal(env.observability.metricsToken, "um-token-com-mais-de-16"); assert.equal(env.observability.errorWebhookUrl, "https://discord.com/api/webhooks/1/abc");
process.env.ERROR_WEBHOOK_URL = "http://inseguro.example/x"; ({ env } = await import("../.test-build/config/env.js?c"));
assert.equal(env.observability.errorWebhookUrl, undefined, "só https");
process.env.METRICS_TOKEN = "curto";
await assert.rejects(import("../.test-build/config/env.js?d"), /METRICS_TOKEN/);
console.log("routes32 ok");
process.exit(0);
