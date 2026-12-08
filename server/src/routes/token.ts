import { Router } from "express";
import { env } from "../config/env.js";
import { channelRoomName, findChannelForMember } from "../groups/groups.js";
import { sanitizeRoomName } from "../lib/validate.js";
import { getPublicProfile } from "../profile/profile.js";
import { createRoomToken } from "../services/livekit.js";
import { getDb } from "../storage/database.js";

export const tokenRouter = Router();

// POST /api/token  { "room": "geral" }          -> sala rápida (aberta)
// POST /api/token  { "channelId": "chn_..." }   -> canal de um grupo (só para membros)
// Com o cabeçalho Authorization: Bearer <sessão>. O nome vem da sessão, não do que o navegador mandar.
tokenRouter.post("/", async (req, res, next) => {
  try {
    const auth = req.auth!; // garantido pelo requireSession

    // Convidados aparecem com uma etiqueta, para todos saberem quem tem conta.
    const username = auth.kind === "guest" ? `${auth.displayName} (convidado)` : auth.displayName;

    let room: string;
    let title: string;
    let subtitle: string | null = null;

    if (typeof req.body?.channelId === "string") {
      const found = findChannelForMember(getDb(), auth.subjectId, req.body.channelId);
      if (!found) {
        // Mesma resposta para "não existe" e "não é seu": não revela quais canais existem.
        res.status(404).json({ error: "Canal não encontrado." });
        return;
      }
      room = channelRoomName(found.channel.id);
      title = `# ${found.channel.name}`;
      subtitle = found.group.name;
    } else {
      const slug = sanitizeRoomName(req.body?.room);
      if (!slug) {
        res.status(400).json({ error: "Nome de sala inválido (use de 1 a 32 letras, números, - ou _)." });
        return;
      }
      room = slug;
      title = `# ${slug}`;
    }

    const token = await createRoomToken({
      subjectId: auth.subjectId,
      username,
      room,
      profile: getPublicProfile(getDb(), auth),
    });
    res.json({ token, url: env.livekitUrl, room, username, title, subtitle });
  } catch (err) {
    next(err);
  }
});
