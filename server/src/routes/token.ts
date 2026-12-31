import { Router } from "express";
import { env } from "../config/env.js";
import { roomIsFull } from "../groups/capacity.js";
import { isTextChannel } from "../groups/channelAccess.js";
import { channelIdOfRoom, channelRoomName, findChannelForMember, isChannelRoom } from "../groups/groups.js";
import { nameInGroup } from "../groups/nicknames.js";
import { sanitizeRoomName } from "../lib/validate.js";
import { getCallRegistry } from "./calls.js";
import { getPublicProfile } from "../profile/profile.js";
import { createRoomToken, getRoomSnapshot, type PublishAccess } from "../services/livekit.js";
import { isStageChannel, resetStageSession } from "../groups/stage.js";
import { can, standingOf } from "../groups/roles.js";
import { callAccessOf } from "../services/groupAccess.js";
import { activeTimeout, formatDuration } from "../groups/moderation.js";
import { getDb } from "../storage/database.js";

export const tokenRouter = Router();

/** A sala do palco está vazia agora? Sem resposta do LiveKit, diz que não (na dúvida, ninguém perde o lugar). */
async function stageRoomIsEmpty(room: string): Promise<boolean> {
  try {
    const rooms = await getRoomSnapshot();
    return (rooms.find((r) => r.name === room)?.participants.length ?? 0) === 0;
  } catch {
    return false;
  }
}

/** O canal de voz está cheio para esta pessoa? Sem resposta do LiveKit, diz que não (na dúvida, deixa entrar). */
async function channelIsFull(limit: number, room: string, subjectId: string, bypass: boolean): Promise<boolean> {
  if (bypass) return false;
  try {
    const rooms = await getRoomSnapshot();
    const identities = rooms.find((r) => r.name === room)?.participants.map((p) => p.identity) ?? [];
    return roomIsFull(limit, identities, subjectId, false);
  } catch {
    return false;
  }
}

// POST /api/token  { "room": "geral" }          -> sala rápida (aberta)
// POST /api/token  { "channelId": "chn_..." }   -> canal de um grupo (só para membros)
// POST /api/token  { "callId": "..." }            -> ligação direta entre amigos (só para os dois)
// Com o cabeçalho Authorization: Bearer <sessão>. O nome vem da sessão, não do que o navegador mandar.
tokenRouter.post("/", async (req, res, next) => {
  try {
    const auth = req.auth!; // garantido pelo requireSession

    // Convidados aparecem com uma etiqueta, para todos saberem quem tem conta.
    let username = auth.kind === "guest" ? `${auth.displayName} (convidado)` : auth.displayName;

    let room: string;
    let title: string;
    let subtitle: string | null = null;
    // O que a pessoa pode publicar na chamada (nos canais de constelação vem do cargo; no resto, tudo).
    let access: PublishAccess = { speak: true, video: true };
    // Só nos canais de palco: o papel de quem entra (a plateia entra sem poder publicar).
    let stageRole: "moderator" | "speaker" | "audience" | undefined;

    if (typeof req.body?.callId === "string") {
      // Ligação direta: só quem faz parte dela (e quem recebe só depois de atender). Mesma resposta para "não existe" e "não é sua".
      if (auth.kind === "guest") {
        res.status(403).json({ error: "Ligações diretas são só para contas." });
        return;
      }
      const found = getCallRegistry().forToken(req.body.callId, auth.subjectId);
      if (!found) {
        res.status(404).json({ error: "Ligação não encontrada (talvez já tenha acabado)." });
        return;
      }
      room = found.room;
      title = "Ligação direta";
      subtitle = "Ligação direta";
    } else if (typeof req.body?.channelId === "string") {
      let found = findChannelForMember(getDb(), auth.subjectId, req.body.channelId);
      if (!found) {
        // Mesma resposta para "não existe" e "não é seu": não revela quais canais existem.
        res.status(404).json({ error: "Canal não encontrado." });
        return;
      }
      if (isTextChannel(found.channel)) {
        res.status(400).json({ error: "Este canal é só de texto: não tem chamada." });
        return;
      }
      // Palco vazio = sessão nova: speakers convidados e fila de antes não valem mais (a sala vazia não existe no LiveKit).
      if (isStageChannel(found.channel) && (await stageRoomIsEmpty(channelRoomName(found.channel.id)))) {
        if (await resetStageSession(getDb(), found.group.id, found.channel.id)) found = findChannelForMember(getDb(), auth.subjectId, req.body.channelId) ?? found;
      }
      const callAccess = callAccessOf(found.group, auth.subjectId, Date.now(), found.channel);
      if (!callAccess?.connect) {
        const timeout = activeTimeout(found.group, auth.subjectId);
        res.status(403).json({ error: timeout ? `Você está em timeout: faltam ${formatDuration(timeout.until - Date.now())} para poder entrar nas chamadas.` : "Seu cargo nesta constelação não permite entrar nas chamadas." });
        return;
      }
      // Limite de pessoas do canal de voz: cheio = 409 (quem pode tirar gente da chamada entra mesmo assim).
      if (found.channel.userLimit !== undefined) {
        const full = await channelIsFull(found.channel.userLimit, channelRoomName(found.channel.id), auth.subjectId, can(standingOf(found.group, auth.subjectId), "calls.disconnect"));
        if (full) {
          res.status(409).json({ error: `Este canal está cheio (limite de ${found.channel.userLimit} pessoas).`, code: "channel-full" });
          return;
        }
      }
      access = { speak: callAccess.speak, video: callAccess.video };
      stageRole = callAccess.stageRole;
      room = channelRoomName(found.channel.id);
      title = `# ${found.channel.name}`;
      subtitle = found.group.name;
      // Nos canais de uma constelação, a pessoa aparece com o apelido que tem nela (se tiver).
      if (auth.kind !== "guest") username = nameInGroup(found.group, auth.subjectId, username);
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
      access,
    });
    res.json({ token, url: env.livekitUrl, room, username, title, subtitle, canSpeak: access.speak, canVideo: access.video, ...(stageRole ? { stageRole } : {}) });
  } catch (err) {
    next(err);
  }
});

// POST /api/token/screen  { "room": "<nome da sala no LiveKit>" }
// O app Android transmite a tela por uma conexão própria (o navegador do celular não captura a tela). Este token vale só para
// publicar a tela, na sala em que a pessoa já está (a do canal, se for membro, ou uma sala rápida), com o nome dela.
tokenRouter.post("/screen", async (req, res, next) => {
  try {
    const auth = req.auth!;
    const requested: unknown = req.body?.room;
    if (typeof requested !== "string" || requested.length === 0 || requested.length > 80) {
      res.status(400).json({ error: "Sala inválida." });
      return;
    }

    let username = auth.kind === "guest" ? `${auth.displayName} (convidado)` : auth.displayName;
    let room: string;
    if (isChannelRoom(requested)) {
      const found = findChannelForMember(getDb(), auth.subjectId, channelIdOfRoom(requested));
      if (!found) {
        res.status(404).json({ error: "Canal não encontrado." });
        return;
      }
      if (isTextChannel(found.channel)) {
        res.status(400).json({ error: "Este canal é só de texto: não tem chamada." });
        return;
      }
      const callAccess = callAccessOf(found.group, auth.subjectId, Date.now(), found.channel);
      if (!callAccess?.connect || !callAccess.video) {
        res.status(403).json({ error: "Seu cargo nesta constelação não permite transmitir a tela." });
        return;
      }
      room = channelRoomName(found.channel.id);
      if (auth.kind !== "guest") username = nameInGroup(found.group, auth.subjectId, username);
    } else {
      const slug = sanitizeRoomName(requested);
      if (!slug || slug !== requested) {
        res.status(400).json({ error: "Sala inválida." });
        return;
      }
      room = slug;
    }

    const token = await createRoomToken({ subjectId: auth.subjectId, username, room, profile: getPublicProfile(getDb(), auth), phoneScreen: true });
    res.json({ token, url: env.livekitUrl });
  } catch (err) {
    next(err);
  }
});
