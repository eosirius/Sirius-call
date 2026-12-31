import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { env } from "./config/env.js";
import { buildAssetLinks } from "./config/assetlinks.js";
import { requireAccount, requireSession } from "./middleware/requireSession.js";
import { createAccountRouter } from "./routes/account.js";
import { createAuthRouter } from "./routes/auth.js";
import { notificationsRouter } from "./routes/notifications.js";
import { pushRouter } from "./routes/push.js";
import { configureNativePush, nativeProviders } from "./push/native.js";
import { configurePush } from "./push/push.js";
import { createRecoveryRouter } from "./routes/recovery.js";
import { pruneAuthCodes, type SecurityDeps } from "./auth/accountSecurity.js";
import { createMailer } from "./mail/mailer.js";
import { createSmsSender } from "./mail/sms.js";
import { friendsRouter } from "./routes/friends.js";
import { groupsRouter } from "./routes/groups.js";
import { chatRouter } from "./routes/chat.js";
import { webhooksRouter } from "./routes/webhooks.js";
import { mentionsRouter } from "./routes/mentions.js";
import { searchRouter } from "./routes/search.js";
import { chatMediaRouter } from "./routes/chatMedia.js";
import { stickersRouter } from "./routes/stickers.js";
import { avatarsRouter } from "./routes/avatars.js";
import { invitesRouter } from "./routes/invites.js";
import { activityRouter } from "./routes/activity.js";
import { profileRouter } from "./routes/profile.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { configureAlerts, installProcessHandlers, reportError } from "./observability/alerts.js";
import { healthHandlers, metricsHandler, observeRequests, routeLabel } from "./observability/http.js";
import { configureLogging, installConsoleBridge } from "./observability/logger.js";
import { addGauge } from "./observability/metrics.js";
import { getChatHub } from "./chat/hub.js";
import { callsRouter, startCallSweeper } from "./routes/calls.js";
import { roomsRouter } from "./routes/rooms.js";
import { tokenRouter } from "./routes/token.js";
import { setMessageStore } from "./chat/store.js";
import { openFileMessageStore } from "./chat/storeFile.js";
import { openPgMessageStore } from "./chat/storePg.js";
import { openFileMediaStore, openPgMediaStore, setMediaStore } from "./chat/mediaStore.js";
import { validateStickers } from "./chat/stickers.js";
import { startEventSweeper } from "./chat/eventSweeper.js";
import { startReminderSweeper } from "./chat/reminders.js";
import { announceReminder } from "./push/announce.js";
import { createStaticSite } from "./http/staticSite.js";
import { pruneGuestMembers } from "./groups/groups.js";
import { runStageAutoPromote } from "./services/groupAccess.js";
import { startActivityTracker } from "./profile/activity.js";
import { validateCatalog } from "./profile/achievements.js";
import { validateAvatarRewards } from "./profile/avatarRewards.js";
import { validateSoundRewards } from "./profile/soundRewards.js";
import { cleanupPhotos } from "./profile/profile.js";
import { initPhotoStore, setPhotoStore } from "./profile/photoStore.js";
import { openPgPhotoStore } from "./profile/photoStorePg.js";
import { getRoomSnapshot, logLiveKitDiagnostics } from "./services/livekit.js";
import { type DbStore, initDatabase, initPgDatabase } from "./storage/database.js";
import { connectPostgres, describeDatabase, ensureSchema, explainDbError, withTimeout } from "./storage/sql.js";

// Log estruturado e aviso de erro: valem para tudo o que vem abaixo (inclusive o console.log antigo, que vira uma linha JSON em produção).
configureLogging({ level: env.observability.logLevel, format: env.observability.logFormat });
installConsoleBridge();
configureAlerts({ webhookUrl: env.observability.errorWebhookUrl, service: "sirius-call" });

// Onde ficam os dados, antes de aceitar qualquer pedido: no Postgres (com DATABASE_URL) ou em arquivos.
// Se o banco configurado não responder, paramos com erro em vez de cair para arquivos, o que esconderia a perda de dados.
const pool = env.databaseUrl ? await connectPostgres(env.databaseUrl) : null;
let db: DbStore;
if (pool) {
  console.log(`Conectando ao Postgres em ${describeDatabase(env.databaseUrl ?? "")}...`);
  try {
    // Prazo de 90 s (cobre o Neon acordando). Passou disso, o log diz o que houve em vez de ficar mudo.
    db = await withTimeout(
      ensureSchema(pool).then(() => initPgDatabase(pool)),
      90_000,
      "o banco não respondeu em 90 segundos"
    );
    console.log("Postgres conectado.");
  } catch (err) {
    console.error(`Não consegui usar o banco ${describeDatabase(env.databaseUrl ?? "")}: ${explainDbError(err)}`);
    process.exit(1);
  }
} else {
  db = await initDatabase(env.dataDir);
}

// Fotos de perfil (tabela no Postgres, ou arquivos em DATA_DIR/avatars). Faxina das que nenhuma conta usa mais, ao iniciar e a cada hora.
const photos = pool ? setPhotoStore(openPgPhotoStore(pool)) : await initPhotoStore(env.dataDir);
await cleanupPhotos(db, photos).catch(() => 0);
setInterval(() => void cleanupPhotos(db, photos).catch(() => 0), 60 * 60 * 1000).unref();

// Conquistas: confere o catálogo (um erro de digitação numa recompensa aparece no log) e mede o uso a cada minuto.
for (const problem of validateCatalog()) console.warn(`Conquistas: ${problem}`);
for (const problem of validateAvatarRewards()) console.warn(`Avatares de conquista: ${problem}`);
for (const problem of validateSoundRewards()) console.warn(`Sons de conquista: ${problem}`);
startActivityTracker(db, getRoomSnapshot);
startCallSweeper();

// Mensagens de texto dos canais (tabela `messages` no Postgres, ou `messages.json` em DATA_DIR).
const messages = setMessageStore(pool ? openPgMessageStore(pool) : await openFileMessageStore(env.dataDir));

// Fotos e vídeos das mensagens (tabela `chat_media` no Postgres, ou arquivos em DATA_DIR/chat-media). Faxina ao iniciar e a cada hora:
// apaga o que nenhuma mensagem usa mais e o que passou do prazo de guarda (CHAT_MEDIA_RETENTION_DAYS).
const media = setMediaStore(pool ? openPgMediaStore(pool) : await openFileMediaStore(env.dataDir));
async function sweepChatMedia(): Promise<void> {
  const removed = await media.sweep(await messages.attachmentKeys(), { unusedOlderThanMs: 60 * 60 * 1000, retentionMs: env.chatMedia.retentionMs });
  if (removed > 0) console.log(`Mídia do chat: ${removed} arquivo(s) antigo(s) apagado(s).`);
}
await sweepChatMedia().catch(() => undefined);
setInterval(() => void sweepChatMedia().catch(() => undefined), 60 * 60 * 1000).unref();
for (const problem of validateStickers()) console.warn(`Figurinhas: ${problem}`);

// Convidados são temporários: tira dos grupos quem já saiu (ao iniciar e a cada hora).
await pruneGuestMembers(db);
setInterval(() => void pruneGuestMembers(db).catch(() => undefined), 60 * 60 * 1000).unref();
// Palcos com "promover automaticamente": a cada 30 s, quem esperou o tempo combinado na fila passa a falar.
setInterval(() => void runStageAutoPromote(db), 30 * 1000).unref();
// Lembretes (/lembrar): dispara os que venceram (ao vivo ou por push).
startReminderSweeper(db, { deliver: announceReminder });
startEventSweeper(db, { deliver: announceReminder });

// E-mail (códigos de confirmação e de recuperação de senha). Sem provedor configurado, o código aparece só no log.
const mailer = createMailer(env.mail);
const sms = createSmsSender(env.sms);
const security: SecurityDeps = { db, mailer, sms, secret: env.authCodeSecret, twoFactorKey: env.twoFactorKey };
await pruneAuthCodes(db).catch(() => 0);
setInterval(() => void pruneAuthCodes(db).catch(() => 0), 60 * 60 * 1000).unref();

// Aviso com o app fechado (Web Push): só liga se as chaves VAPID existem e estão certas.
{
  const problem = configurePush(env.vapid ?? null);
  if (problem) console.warn(`Web Push desligado: ${problem}`);
  else if (env.vapid) console.log("Web Push ligado.");
  // App nativo: FCM (Android) e APNs (iOS). Cada um só liga se as variáveis existem (e já foram conferidas ao ler o ambiente).
  configureNativePush({ fcm: env.fcm ?? null, apns: env.apns ?? null });
  const native = nativeProviders();
  if (native.fcm) console.log("Aviso por FCM (app Android) ligado.");
  if (native.apns) console.log("Aviso por APNs (app iOS) ligado.");
}

const app = express();
app.disable("x-powered-by");
// Primeiro de tudo: dá um id a cada pedido (X-Request-Id), mede e registra o acesso.
app.use(observeRequests());
app.use(securityHeaders);

// Atrás de um proxy (Render), o IP real vem num cabeçalho. Só confiamos nele se o dono configurar.
if (env.trustProxy > 0) app.set("trust proxy", env.trustProxy);

app.use(cors({ origin: env.clientOrigins }));
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// Saúde e métricas para o Render, o Grafana e quem monitora. /healthz = vivo; /readyz = banco ok e não encerrando;
// /metrics (formato Prometheus) só existe com METRICS_TOKEN e só abre com `Authorization: Bearer <token>`.
let ready = true;
const health = healthHandlers({
  ping: async () => {
    if (pool) await pool.query("select 1");
  },
  isReady: () => ready,
});
app.get("/healthz", health.live);
app.get("/readyz", health.ready);
app.get("/metrics", metricsHandler(env.observability.metricsToken));
addGauge("sirius_sse_connections", "Conexões de tempo real (chat) abertas agora.", () => getChatHub().size());

// O client pergunta isto para saber como saem os códigos de e-mail/SMS e quais botões de baixar o app mostrar.
app.get("/api/config", (_req, res) => {
  res.json({
    emailDelivery: mailer.kind,
    smsDelivery: sms.kind,
    desktopDownloadUrl: env.desktopDownloadUrl ?? null,
    androidDownloadUrl: env.androidDownloadUrl ?? null,
    // Limites de foto e vídeo no chat: o app confere o tamanho antes de enviar (o servidor confere de novo).
    chatMedia: { imageMaxBytes: env.chatMedia.imageMaxBytes, videoMaxBytes: env.chatMedia.videoMaxBytes },
  });
});

// Liga o site ao app Android (.apk): o Android só esconde a barra de endereço do app se este arquivo confirmar o pacote e a chave.
// Vem antes do site estático para valer em produção; sem as variáveis, responde 404 (o app funciona igual, com a barra).
app.get("/.well-known/assetlinks.json", (_req, res) => {
  const links = buildAssetLinks(env.androidPackage, env.androidFingerprints);
  if (!links) {
    res.status(404).type("text/plain").send("Não encontrado.");
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.json(links);
});

// Cadastro e convidado são abertos (só com limite de tentativas por IP). Grupos, salas e tokens exigem uma sessão válida.
app.use("/api/auth", createAuthRouter({ twoFactorKey: env.twoFactorKey }));
app.use("/api/notifications", notificationsRouter);
app.use("/api/push", pushRouter);
app.use("/api/auth", createRecoveryRouter(security));
app.use("/api/account", requireSession, requireAccount, createAccountRouter(security));
app.use("/api/invites", invitesRouter);
app.use("/api/avatars", avatarsRouter);
app.use("/api/profile", requireSession, profileRouter);
app.use("/api/activity", requireSession, activityRouter);
app.use("/api/friends", requireSession, requireAccount, friendsRouter);
app.use("/api/calls", requireSession, requireAccount, callsRouter);
app.use("/api/groups", requireSession, groupsRouter);
app.use("/api/chat-media", chatMediaRouter);
app.use("/api/stickers", requireSession, stickersRouter);
app.use("/api/chat", requireSession, chatRouter);
app.use("/api/webhooks", webhooksRouter); // sem sessão: o endereço secreto é a credencial
app.use("/api/search", requireSession, searchRouter);
app.use("/api/mentions", requireSession, mentionsRouter);
app.use("/api/token", requireSession, tokenRouter);
app.use("/api/rooms", requireSession, roomsRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Rota não encontrada." });
});

// Em produção o servidor também entrega o site (a pasta gerada por `npm run build`).
// Assim basta publicar um único serviço. Em desenvolvimento a pasta não existe e o Vite cuida do site.
const clientDist = fileURLToPath(new URL("../../client/dist", import.meta.url));
if (existsSync(clientDist)) {
  // Site comprimido (Brotli/gzip) uma vez e guardado na memória; /assets com cache de 1 ano, index.html sempre revalidado.
  const site = createStaticSite(clientDist);
  app.use(site.handler);
  void site.warmUp();
  console.log(`Servindo o site de ${clientDist}`);
}

app.use((_req, res) => {
  res.status(404).json({ error: "Rota não encontrada." });
});

// Tratamento central de erros: o detalhe vai para o log, o cliente recebe uma mensagem genérica.
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  void reportError(err, { kind: "http", route: routeLabel(req, 500), method: req.method });
  res.status(500).json({ error: "Erro interno do servidor." });
});

// O que escapar de tudo (promessa sem tratamento, exceção): registra e avisa; a exceção termina as gravações e reinicia limpo.
installProcessHandlers(async () => {
  await db.flush();
  await messages.flush();
});

const server = app.listen(env.port, () => {
  console.log(`Servidor rodando em http://localhost:${env.port}`);
  console.log(
    pool ? `Dados no Postgres: ${describeDatabase(env.databaseUrl ?? "")}` : `Dados em ${env.dataDir} (arquivos locais)`
  );
  console.log(
    mailer.kind === "log"
      ? "E-mail: nenhum provedor configurado. Os códigos por e-mail aparecerão só neste log (veja RESEND_API_KEY e MAIL_FROM no DEPLOY.md)."
      : `E-mail: envio por ${mailer.kind === "resend" ? "Resend" : "SMTP"}.`
  );
  console.log(
    sms.kind === "log"
      ? "SMS: nenhum provedor configurado. Os códigos por SMS aparecerão só neste log (veja TWILIO_* no DEPLOY.md)."
      : "SMS: envio pela Twilio."
  );
  void logLiveKitDiagnostics();
});

// O Render avisa (SIGTERM) antes de reiniciar ou trocar de versão: termina as gravações pendentes antes de sair.
let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  ready = false; // /readyz passa a responder 503: o balanceador para de mandar pedidos novos
  console.log(`${signal} recebido: finalizando gravações...`);
  server.close();
  const timeout = setTimeout(() => process.exit(1), 10_000);
  try {
    await db.flush();
    await messages.flush();
    await pool?.end();
  } catch (err) {
    console.error("Erro ao finalizar:", err);
  }
  clearTimeout(timeout);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
