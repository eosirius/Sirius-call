/*
 * Service worker mínimo do Sirius-call. Ele existe para o navegador reconhecer o site como app instalável e para
 * mostrar um aviso decente quando o app instalado abre sem internet. Não guarda NADA em cache: assim um deploy
 * novo chega sempre inteiro (nunca uma mistura de arquivos velhos e novos) e a API, as fotos e o LiveKit passam direto.
 * Só os pedidos de página (navegação) passam por aqui, e só para trocar a tela de erro do navegador pelo aviso abaixo.
 */
const OFFLINE_PAGE = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sirius-call</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#060913;color:#e5e7eb;font-family:system-ui,sans-serif;text-align:center;padding:24px">
<div><h1 style="font-size:20px;margin:0 0 8px">Sem conexão</h1>
<p style="color:#9ca3af;margin:0 0 20px">O Sirius-call precisa de internet para funcionar. Confira a conexão e tente de novo.</p>
<button onclick="location.reload()" style="background:#38bdf8;color:#060913;border:0;border-radius:999px;padding:10px 22px;font-size:15px;font-weight:600">Tentar de novo</button></div>
</body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate") return; // tudo o mais vai direto para a rede, sem passar pelo worker
  event.respondWith(
    fetch(request).catch(
      () => new Response(OFFLINE_PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } })
    )
  );
});
