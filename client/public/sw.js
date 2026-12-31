/*
 * Service worker do Sirius-call. Ele existe para (1) o navegador reconhecer o site como app instalável, (2) mostrar um aviso
 * decente quando o app instalado abre sem internet, (3) guardar em cache SÓ os arquivos de /assets/ (o Vite coloca um código
 * no nome de cada um, então o conteúdo de um nome nunca muda: um deploy novo traz nomes novos e nunca mistura arquivo velho
 * com novo) e (4) mostrar o aviso de mensagens com o app fechado (Web Push).
 * Nunca entram no cache: a página (index.html), a API, as fotos/mídias e o LiveKit. Tudo isso vai direto para a rede.
 */
const ASSET_CACHE = "sirius-assets-v1";
const ASSET_CACHE_MAX = 80; // arquivos guardados; o excedente (os mais antigos) sai

const OFFLINE_PAGE = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sirius-call</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#060913;color:#e5e7eb;font-family:system-ui,sans-serif;text-align:center;padding:24px">
<div><h1 style="font-size:20px;margin:0 0 8px">Sem conexão</h1>
<p style="color:#9ca3af;margin:0 0 20px">O Sirius-call precisa de internet para funcionar. Confira a conexão e tente de novo.</p>
<button onclick="location.reload()" style="background:#38bdf8;color:#060913;border:0;border-radius:999px;padding:10px 22px;font-size:15px;font-weight:600">Tentar de novo</button></div>
</body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    // Apaga caches de versões antigas do worker e assume as abas abertas.
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== ASSET_CACHE).map((n) => caches.delete(n))))
      .catch(() => undefined)
      .then(() => self.clients.claim())
  )
);

async function trimAssets(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - ASSET_CACHE_MAX; i++) await cache.delete(keys[i]); // keys() vem na ordem de inclusão
}

async function assetResponse(request) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  // Só guarda resposta inteira e válida (nada de 404/erro/parcial): um erro passageiro não pode ficar preso no cache.
  if (response.ok && response.status === 200 && response.type === "basic") {
    await cache.put(request, response.clone());
    await trimAssets(cache);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () => new Response(OFFLINE_PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } })
      )
    );
    return;
  }
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith("/assets/") && !request.headers.has("range")) {
    event.respondWith(assetResponse(request));
  }
  // todo o resto (API, fotos, LiveKit) vai direto para a rede, sem passar pelo worker
});

/*
 * Aviso com o app fechado (Web Push). O servidor manda um JSON cifrado { title, body, tag, channelId, threadId? }; o navegador
 * decifra e chama "push". Se a pessoa já está olhando o Sirius-call (aba em foco), não mostramos nada: ela já vê a mensagem.
 * EXCEÇÃO no iPhone/iPad: o Safari cancela a inscrição de quem recebe um push e não mostra nenhum aviso ("push silencioso"),
 * então lá o aviso é SEMPRE mostrado.
 */
const IS_IOS = /iPhone|iPad|iPod/.test(self.navigator.userAgent);

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Sirius-call";
  const body = typeof data.body === "string" ? data.body : "";
  const channelId = typeof data.channelId === "string" ? data.channelId : "";
  const threadId = typeof data.threadId === "string" ? data.threadId : "";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      if (!IS_IOS && windows.some((w) => w.visibilityState === "visible" && w.focused)) return undefined;
      return self.registration.showNotification(title, {
        body,
        tag: typeof data.tag === "string" ? data.tag : channelId || "sirius-call",
        renotify: true,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        data: { channelId, threadId },
      });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const info = event.notification.data || {};
  const channelId = typeof info.channelId === "string" ? info.channelId : "";
  const threadId = typeof info.threadId === "string" ? info.threadId : "";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows[0];
      if (open) {
        if (channelId) open.postMessage({ type: "open-channel", channelId, threadId });
        return open.focus();
      }
      // App fechado: abre e deixa o canal na URL; o app o lê ao iniciar (?canal=).
      return self.clients.openWindow(channelId ? "/?canal=" + encodeURIComponent(channelId) : "/");
    })
  );
});
