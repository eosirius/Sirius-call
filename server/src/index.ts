import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { env } from "./config/env.js";
import { createAccessCodeGuard } from "./middleware/accessCode.js";
import { createInviteOrCodeGuard } from "./middleware/inviteOrCode.js";
import { requireSession } from "./middleware/requireSession.js";
import { createAuthRouter } from "./routes/auth.js";
import { groupsRouter } from "./routes/groups.js";
import { avatarsRouter } from "./routes/avatars.js";
import { invitesRouter } from "./routes/invites.js";
import { profileRouter } from "./routes/profile.js";
import { roomsRouter } from "./routes/rooms.js";
import { tokenRouter } from "./routes/token.js";
import { pruneGuestMembers } from "./groups/groups.js";
import { cleanupPhotos } from "./profile/profile.js";
import { initPhotoStore } from "./profile/photoStore.js";
import { logLiveKitDiagnostics } from "./services/livekit.js";
import { initDatabase } from "./storage/database.js";

// Abre (ou cria) o arquivo de contas antes de aceitar qualquer pedido.
const db = await initDatabase(env.dataDir);

// Fotos de perfil (arquivos em DATA_DIR/avatars). Faxina das que nenhuma conta usa mais, ao iniciar e a cada hora.
const photos = await initPhotoStore(env.dataDir);
await cleanupPhotos(db, photos).catch(() => 0);
setInterval(() => void cleanupPhotos(db, photos).catch(() => 0), 60 * 60 * 1000).unref();

// Convidados são temporários: tira dos grupos quem já saiu (ao iniciar e a cada hora).
await pruneGuestMembers(db);
setInterval(() => void pruneGuestMembers(db).catch(() => undefined), 60 * 60 * 1000).unref();

const app = express();
app.disable("x-powered-by");

// Atrás de um proxy (Render), o IP real vem num cabeçalho. Só confiamos nele se o dono configurar.
if (env.trustProxy > 0) app.set("trust proxy", env.trustProxy);

app.use(cors({ origin: env.clientOrigins }));
app.use(express.json({ limit: "10kb" }));

const accessCodeGuard = createAccessCodeGuard(env.accessCode);

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

// O client pergunta isto para saber se deve mostrar o campo de código de acesso.
app.get("/api/config", (_req, res) => {
  res.json({ requiresCode: Boolean(env.accessCode) });
});

// Cadastro e convidado exigem o código (se houver). Grupos, salas e tokens exigem uma sessão válida.
// Um convite válido vale como o código de acesso: o amigo convidado não precisa saber o código do servidor.
app.use("/api/auth", createAuthRouter(createInviteOrCodeGuard(accessCodeGuard)));
app.use("/api/invites", invitesRouter);
app.use("/api/avatars", avatarsRouter);
app.use("/api/profile", requireSession, profileRouter);
app.use("/api/groups", requireSession, groupsRouter);
app.use("/api/token", requireSession, tokenRouter);
app.use("/api/rooms", requireSession, roomsRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Rota não encontrada." });
});

// Em produção o servidor também entrega o site (a pasta gerada por `npm run build`).
// Assim basta publicar um único serviço. Em desenvolvimento a pasta não existe e o Vite cuida do site.
const clientDist = fileURLToPath(new URL("../../client/dist", import.meta.url));
if (existsSync(clientDist)) {
  // Arquivos de /assets têm o hash no nome, então podem ficar em cache por muito tempo.
  app.use("/assets", express.static(path.join(clientDist, "assets"), { maxAge: "1y", immutable: true }));
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
  console.log(`Servindo o site de ${clientDist}`);
}

app.use((_req, res) => {
  res.status(404).json({ error: "Rota não encontrada." });
});

// Tratamento central de erros: o detalhe vai para o log, o cliente recebe uma mensagem genérica.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Erro no servidor:", err);
  res.status(500).json({ error: "Erro interno do servidor." });
});

app.listen(env.port, () => {
  console.log(`Servidor rodando em http://localhost:${env.port}`);
  console.log(`Dados em ${env.dataDir}`);
  if (env.accessCode) console.log("Código de cadastro ativado.");
  void logLiveKitDiagnostics();
});
