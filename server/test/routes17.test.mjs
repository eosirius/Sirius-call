import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { initDatabase } from "../.test-build/storage/database.js";
import { registerUser } from "../.test-build/auth/accounts.js";
import { createAuthRouter } from "../.test-build/routes/auth.js";
import { securityHeaders } from "../.test-build/middleware/securityHeaders.js";

// ---- cabeçalhos
function run(req) {
  const headers = {};
  let nexted = false;
  securityHeaders(req, { setHeader: (k, v) => (headers[k] = v) }, () => (nexted = true));
  assert.ok(nexted);
  return headers;
}
let h = run({ path: "/api/friends", secure: true });
assert.equal(h["X-Content-Type-Options"], "nosniff");
assert.equal(h["X-Frame-Options"], "DENY");
assert.match(h["Content-Security-Policy"], /frame-ancestors 'none'/);
assert.doesNotMatch(h["Content-Security-Policy"], /script-src|connect-src|default-src/, "a política não pode limitar scripts nem conexões do LiveKit");
assert.match(h["Permissions-Policy"], /camera=\(self\).*microphone=\(self\).*display-capture=\(self\)/, "câmera, microfone e tela continuam funcionando");
assert.equal(h["Cache-Control"], "no-store", "API sem cache");
assert.ok(h["Strict-Transport-Security"], "HSTS em HTTPS");
h = run({ path: "/", secure: false });
assert.equal(h["Cache-Control"], undefined, "o site estático mantém o cache dele");
assert.equal(h["Strict-Transport-Security"], undefined, "sem HSTS em HTTP puro (localhost)");

// ---- login: limite por IP além do limite por conta
const dir = await mkdtemp(path.join(os.tmpdir(), "e17-"));
const db = await initDatabase(dir);
await registerUser(db, "Olga", "senha-bem-longa-1");
const router = createAuthRouter();
async function login(ip, username, password) {
  const route = router.routes.find((r) => r.method === "POST" && r.path === "/login");
  const res = { statusCode: 200, body: undefined }; res.status = (c) => ((res.statusCode = c), res);
  const req = { ip, body: { username, password }, params: {}, query: {} };
  let i = 0;
  return new Promise((resolve, reject) => {
    res.json = (b) => ((res.body = b), resolve(res), res);
    const next = (err) => { if (err) return reject(err); const hd = route.handlers[i++]; if (!hd) return resolve(res); Promise.resolve(hd(req, res, next)).catch(reject); };
    next();
  });
}
// Um atacante testa a mesma senha em 60 contas diferentes: cada conta vê só 1 tentativa, mas o IP é barrado.
for (let n = 0; n < 60; n++) assert.equal((await login("9.9.9.9", `Alvo${n}`, "senha-vazada-1")).statusCode, 401);
const blocked = await login("9.9.9.9", "Alvo99", "senha-vazada-1");
assert.equal(blocked.statusCode, 429); assert.match(blocked.body.error, /deste endereço/);
assert.equal((await login("9.9.9.9", "Olga", "senha-bem-longa-1")).statusCode, 429, "nem a senha certa passa enquanto o IP está barrado");
// Outro IP não é afetado, e a conta continua entrando normalmente.
assert.equal((await login("8.8.8.8", "Olga", "senha-bem-longa-1")).statusCode, 200);
assert.equal((await login("8.8.8.8", "Olga", "errada-1234")).statusCode, 401, "senha errada segue sendo 401 de login (nunca 403/400 aqui)");
console.log("routes17 ok");
