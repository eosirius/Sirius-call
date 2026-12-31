import type { NextFunction, Request, Response } from "express";
import express, { Router } from "express";
import { createRateLimiter } from "../auth/rateLimit.js";
import { getChatHub } from "../chat/hub.js";
import { getMessageStore } from "../chat/store.js";
import { removeEventsOfChannels } from "../chat/events.js";
import { removePollsOfChannels } from "../chat/polls.js";
import {
  channelIdOfRoom,
  channelRoomName,
  createChannel,
  createGroup,
  deleteChannel,
  deleteGroup,
  disconnectFromCall,
  findChannelForMember,
  GROUP_LIMITS,
  listBans,
  recordCallDisconnect,
  recordCallMute,
  transferOwnership,
  unbanMember,
  banMember,
  kickMember,
  leaveGroup,
  authorizedGroup,
  listGroupsFor,
  renameChannel,
  setMemberRole,
  updateGroup,
  type GroupError,
} from "../groups/groups.js";
import { parseGalleryIcon, photoIcon } from "../groups/icons.js";
import {
  createInvite,
  INVITE_LIMITS,
  listInvites,
  parseInviteOptions,
  revokeInvite,
  normalizeInviteCode,
} from "../groups/invites.js";
import { AUDIT_PAGE, displayNameOf, readAudit } from "../groups/audit.js";
import { createRole, deleteRole, parsePermissionList, parseRoleInput, reorderRoles, setEveryonePermissions, setMemberCustomRoles, updateRole } from "../groups/customRoles.js";
import { listMembers } from "../groups/members.js";
import { AUTOMOD_LIMITS, automodOf, deleteAutomodRule, findHeld, finishHeld, isAutomodType, listHeld, setAutomodRule } from "../groups/automod.js";
import { clearMemberTimeout, setChannelSlowmode, setMemberTimeout, SLOWMODE_OPTIONS, TIMEOUT_LIMITS } from "../groups/moderation.js";
import { postHeldMessage } from "../chat/chat.js";
import { announceNewMessage } from "../push/announce.js";
import { accountNameOf, parseNickname, setNickname } from "../groups/nicknames.js";
import { isAssignableRole, MAX_MODERATORS } from "../groups/roles.js";
import { buildGroupViews } from "../groups/view.js";
import { listWelcomeAnswers, memberWelcomeView, saveWelcomeScreen, submitWelcomeAnswers, welcomePending, type WelcomeResult } from "../groups/welcome.js";
import { can, standingOf } from "../groups/roles.js";
import { THREAD_LIMITS } from "../chat/threadState.js";
import { applyGroupCallAccess, applyStageAccess } from "../services/groupAccess.js";
import { sanitizeLabel } from "../lib/validate.js";
import { WEBHOOK_LIMITS, createWebhook, deleteWebhook, listWebhooks, regenerateWebhook } from "../groups/webhooks.js";
import { requireAccount } from "../middleware/requireSession.js";
import { closeRoom, getRoomSnapshot, muteSubjectInRooms, notifyRoom, removeSubjectFromRooms } from "../services/livekit.js";
import { AUTO_PROMOTE_OPTIONS, STAGE_LIMITS, closeStage, inviteToStage, lowerHand, newStageRecord, openStage, parseStageText, raiseHand, removeFromStage, updateStage } from "../groups/stage.js";
import { updateLiveNames } from "../services/liveNames.js";
import { PHOTO_MAX_BYTES, getPhotoStore } from "../profile/photoStore.js";
import { getDb } from "../storage/database.js";

export const groupsRouter = Router();

// Cada troca de foto de constelação grava um arquivo: limite por pessoa para ninguém encher o disco.
const iconPhotoLimiter = createRateLimiter({ max: 20, windowMs: 60 * 60 * 1000 });
const readIconImage = express.raw({ type: ["image/jpeg", "image/webp"], limit: PHOTO_MAX_BYTES });

/** Lê o corpo como bytes; se for grande demais ou de outro tipo, responde com uma mensagem clara. */
function iconImageBody(req: Request, res: Response, next: NextFunction): void {
  readIconImage(req, res, (err?: unknown) => {
    if (err) {
      const tooLarge = (err as { status?: number }).status === 413;
      res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? "Foto grande demais." : "Não foi possível ler a foto." });
      return;
    }
    next();
  });
}

const ERRORS: Record<GroupError, { status: number; message: string }> = {
  "not-found": { status: 404, message: "Grupo ou canal não encontrado." },
  forbidden: { status: 403, message: "Seu cargo nesta constelação não permite isso." },
  limit: {
    status: 409,
    message: `Limite atingido (até ${GROUP_LIMITS.groupsPerOwner} grupos por conta, ${GROUP_LIMITS.channelsPerGroup} canais por grupo e ${INVITE_LIMITS.activePerGroup} convites ativos por grupo e ${MAX_MODERATORS} oficiais por grupo).`,
  },
  "last-channel": { status: 409, message: "Um grupo precisa ter pelo menos um canal." },
  full: { status: 409, message: `Este grupo está cheio (até ${GROUP_LIMITS.membersPerGroup} pessoas).` },
  "owner-leave": { status: 409, message: "O Comandante não pode sair da constelação. Transfira o comando ou apague-a, se quiser encerrá-la." },
  hierarchy: { status: 403, message: "Você não pode fazer isso com alguém de cargo igual ou superior ao seu." },
  self: { status: 409, message: "Isso não vale para você mesmo (para sair da constelação, use \"Sair\")." },
  guest: { status: 409, message: "Convidados não podem ter cargo, ser banidos nem assumir o comando (para tirar um convidado, use Expulsar da constelação)." },
  banned: { status: 403, message: "Você foi banido desta constelação e não pode entrar por convite." },
  "bad-confirm": { status: 400, message: "Confirmação inválida: digite o nome da constelação exatamente como está." },
  duplicate: { status: 409, message: "Já existe um cargo com esse nome." },
  "bad-input": { status: 400, message: "Pedido inválido." },
  "stage-closed": { status: 409, message: "O palco está fechado." },
  "stage-full": { status: 409, message: "A fila do palco está cheia." },
  "cannot-join": { status: 409, message: "Esta pessoa não pode entrar em chamadas agora (cargo ou timeout)." },
  "webhook-limit": { status: 409, message: `Limite de webhooks atingido (${WEBHOOK_LIMITS.perChannel} por canal e ${WEBHOOK_LIMITS.perGroup} por constelação).` },
  "target-limit": { status: 409, message: `Essa pessoa já comanda o máximo de constelações (${GROUP_LIMITS.groupsPerOwner}) e não pode assumir outra.` },
};

export function sendGroupError(res: Response, error: GroupError): void {
  const { status, message } = ERRORS[error];
  res.status(status).json({ error: message });
}

/** Os grupos da pessoa já com os canais e quem está em cada um. */
export async function viewsFor(subjectId: string) {
  const groups = listGroupsFor(getDb(), subjectId);
  // Só consultamos o LiveKit se a pessoa tem algum grupo.
  let rooms: Awaited<ReturnType<typeof getRoomSnapshot>> = [];
  let presenceKnown = true;
  if (groups.length > 0) {
    try {
      rooms = await getRoomSnapshot();
    } catch (err) {
      presenceKnown = false;
      // Quem está em cada canal é só um enfeite da lista: se o LiveKit não responder (chaves ou URL
      // erradas, instabilidade), os grupos continuam funcionando, só sem a presença. O erro vai para o log.
      console.error("Não consegui consultar o LiveKit (presença nos canais):", err);
    }
  }
  // Tópicos ativos por canal (só um enfeite da lista: se falhar, os grupos continuam funcionando sem o número).
  let threadCounts: Record<string, number> = {};
  try {
    const channelIds = groups.flatMap((g) => g.channels.map((c) => c.id));
    threadCounts = await getMessageStore().countActiveThreads(channelIds, Date.now() - THREAD_LIMITS.autoArchiveMs);
  } catch (err) {
    console.error("Não consegui contar os tópicos ativos:", err);
  }
  return buildGroupViews(groups, rooms, subjectId, threadCounts, (id) => displayNameOf(getDb().get(), id), presenceKnown);
}

// GET /api/groups  -> { groups: [{ id, name, isOwner, channels: [{ id, name, room, participants }] }] }
// Convidados também podem consultar (a lista deles fica vazia até entrarem num grupo por convite).
groupsRouter.get("/", async (req, res, next) => {
  try {
    res.json({ groups: await viewsFor(req.auth!.subjectId) });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups  { name, icon?: "g:<id da galeria>" }   (só conta)
groupsRouter.post("/", requireAccount, async (req, res, next) => {
  try {
    const name = sanitizeLabel(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "Nome do grupo inválido (use de 1 a 32 caracteres)." });
      return;
    }
    // A foto da galeria já pode vir na criação; a foto enviada vem depois, por PUT /:groupId/icon/photo.
    const rawIcon: unknown = req.body?.icon;
    const icon = rawIcon === undefined || rawIcon === null ? null : parseGalleryIcon(rawIcon);
    if (rawIcon !== undefined && rawIcon !== null && icon === null) {
      res.status(400).json({ error: "Foto da galeria inválida." });
      return;
    }
    const result = await createGroup(getDb(), req.auth!.subjectId, name, Date.now(), icon);
    if (!result.ok) return sendGroupError(res, result.error);

    const view = (await viewsFor(req.auth!.subjectId)).find((g) => g.id === result.value.id);
    res.status(201).json({ group: view });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId   (só o Comandante)
groupsRouter.delete("/:groupId", requireAccount, async (req, res, next) => {
  try {
    const result = await deleteGroup(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);

    // Desconecta quem ainda estava nos canais apagados.
    await Promise.all(result.value.roomNames.map(closeRoom));
    // As conversas dos canais apagados vão embora junto.
    await getMessageStore().removeChannels(result.value.roomNames.map(channelIdOfRoom));
    await removePollsOfChannels(getDb(), result.value.roomNames.map(channelIdOfRoom)).catch(() => undefined);
    await removeEventsOfChannels(getDb(), result.value.roomNames.map(channelIdOfRoom)).catch(() => undefined);
    // A foto enviada da constelação apagada vai embora junto.
    if (result.value.photoKey) await getPhotoStore().remove(result.value.photoKey);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/groups/:groupId  { name?, icon?: "g:<id>" | null }   (só o Comandante)
// Troca o nome e/ou a foto da galeria (null = volta à figura de constelação). A foto enviada tem rota própria, logo abaixo.
groupsRouter.patch("/:groupId", requireAccount, async (req, res, next) => {
  try {
    const body: { name?: unknown; icon?: unknown } = req.body ?? {};
    const edit: { name?: string; icon?: string | null } = {};
    if (body.name !== undefined) {
      const name = sanitizeLabel(body.name);
      if (!name) {
        res.status(400).json({ error: "Nome do grupo inválido (use de 1 a 32 caracteres)." });
        return;
      }
      edit.name = name;
    }
    if (body.icon !== undefined) {
      if (body.icon === null) edit.icon = null;
      else {
        const icon = parseGalleryIcon(body.icon);
        if (!icon) {
          res.status(400).json({ error: "Foto da galeria inválida." });
          return;
        }
        edit.icon = icon;
      }
    }
    if (edit.name === undefined && edit.icon === undefined) {
      res.status(400).json({ error: "Nada para alterar." });
      return;
    }
    const result = await updateGroup(getDb(), req.auth!.subjectId, req.params.groupId, edit);
    if (!result.ok) return sendGroupError(res, result.error);
    if (result.value.previousPhotoKey) await getPhotoStore().remove(result.value.previousPhotoKey);

    const view = (await viewsFor(req.auth!.subjectId)).find((g) => g.id === req.params.groupId);
    res.json({ group: view });
  } catch (err) {
    next(err);
  }
});

// PUT /api/groups/:groupId/icon/photo  (corpo = a imagem em JPEG ou WebP, já recortada e reduzida pelo app)   (só o Comandante)
groupsRouter.put("/:groupId/icon/photo", requireAccount, iconImageBody, async (req, res, next) => {
  try {
    const actorId = req.auth!.subjectId;
    // Confere a permissão ANTES de gravar o arquivo: quem não é o Comandante não cria nem uma foto solta.
    const allowed = authorizedGroup(getDb().get().groups, actorId, req.params.groupId, "group.edit");
    if (!allowed.ok) return sendGroupError(res, allowed.error);
    if (!iconPhotoLimiter.consume(actorId)) {
      res.status(429).json({ error: "Muitas trocas de foto. Tente de novo mais tarde." });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(415).json({ error: "Envie a foto em JPEG ou WebP." });
      return;
    }
    const key = await getPhotoStore().save(req.body, "avatar");
    if (!key) {
      res.status(400).json({ error: "Arquivo inválido. Envie uma imagem JPEG ou WebP de até 64 KB." });
      return;
    }
    const result = await updateGroup(getDb(), actorId, req.params.groupId, { icon: photoIcon(key) });
    if (!result.ok) {
      await getPhotoStore().remove(key); // o grupo mudou no meio do caminho (ex.: apagado): não deixa o arquivo solto
      return sendGroupError(res, result.error);
    }
    if (result.value.previousPhotoKey) await getPhotoStore().remove(result.value.previousPhotoKey);

    const view = (await viewsFor(actorId)).find((g) => g.id === req.params.groupId);
    res.json({ group: view });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/channels  { name, type?: "voice" | "stage", topic?, description? }   (quem tem "channels.create")
// Canal de palco: poucos falam, muitos ouvem (groups/stage.ts). `topic` e `description` só valem nele.
groupsRouter.post("/:groupId/channels", requireAccount, async (req, res, next) => {
  try {
    const name = sanitizeLabel(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "Nome do canal inválido (use de 1 a 32 caracteres)." });
      return;
    }
    const type = req.body?.type;
    if (type !== undefined && type !== "voice" && type !== "stage") {
      res.status(400).json({ error: "Tipo de canal inválido." });
      return;
    }
    let extra: Parameters<typeof createChannel>[5] = {};
    if (type === "stage") {
      const topic = parseStageText(req.body?.topic, STAGE_LIMITS.topicMax, false);
      const description = parseStageText(req.body?.description, STAGE_LIMITS.descriptionMax, true);
      if (!topic.ok) {
        res.status(400).json({ error: `Tópico inválido (até ${STAGE_LIMITS.topicMax} caracteres).` });
        return;
      }
      if (!description.ok) {
        res.status(400).json({ error: `Descrição inválida (até ${STAGE_LIMITS.descriptionMax} caracteres).` });
        return;
      }
      extra = { type: "stage", stage: newStageRecord(topic.value ?? null, description.value ?? null) };
    }
    const result = await createChannel(getDb(), req.auth!.subjectId, req.params.groupId, name, Date.now(), extra);
    if (!result.ok) return sendGroupError(res, result.error);

    res.status(201).json({ channel: { id: result.value.id, name: result.value.name, type: result.value.type === "stage" ? "stage" : "voice" } });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/groups/:groupId/channels/:channelId  { name?, slowmodeMs?, topic?, description?, autoPromoteMin? }
// Nome e modo lento: quem tem "channels.edit" (o Comandante e cargos com a permissão). Tópico, descrição e promoção automática
// (só canal de palco): quem tem "stage.moderate". Nome do canal (chat e chamada de voz são o mesmo canal); modo lento 0 = desligado,
// só os valores de SLOWMODE_OPTIONS; `topic`/`description` null apagam.
const slowmodeLimiter = createRateLimiter({ max: 10, windowMs: 60 * 1000 });
// Moderar o palco (convidar, tirar, fechar, abrir, editar) e levantar/baixar a mão: limites por pessoa.
const stageLimiter = createRateLimiter({ max: 60, windowMs: 60 * 1000 });
const handLimiter = createRateLimiter({ max: 30, windowMs: 60 * 1000 });
groupsRouter.patch("/:groupId/channels/:channelId", requireAccount, async (req, res, next) => {
  try {
    const wantsName = req.body?.name !== undefined;
    const wantsSlowmode = req.body?.slowmodeMs !== undefined;
    const wantsStage = req.body?.topic !== undefined || req.body?.description !== undefined || req.body?.autoPromoteMin !== undefined;
    if (!wantsName && !wantsSlowmode && !wantsStage) {
      res.status(400).json({ error: "Nada para mudar: mande o nome, o modo lento ou os dados do palco." });
      return;
    }
    const name = wantsName ? sanitizeLabel(req.body?.name) : null;
    if (wantsName && !name) {
      res.status(400).json({ error: "Nome do canal inválido (use de 1 a 32 caracteres)." });
      return;
    }
    if (wantsSlowmode && !SLOWMODE_OPTIONS.includes(req.body?.slowmodeMs)) {
      res.status(400).json({ error: "Modo lento inválido." });
      return;
    }
    const topic = parseStageText(req.body?.topic, STAGE_LIMITS.topicMax, false);
    const description = parseStageText(req.body?.description, STAGE_LIMITS.descriptionMax, true);
    if (!topic.ok) {
      res.status(400).json({ error: `Tópico inválido (até ${STAGE_LIMITS.topicMax} caracteres).` });
      return;
    }
    if (!description.ok) {
      res.status(400).json({ error: `Descrição inválida (até ${STAGE_LIMITS.descriptionMax} caracteres).` });
      return;
    }
    const auto: unknown = req.body?.autoPromoteMin;
    if (auto !== undefined && (typeof auto !== "number" || !AUTO_PROMOTE_OPTIONS.includes(auto))) {
      res.status(400).json({ error: "Tempo de promoção automática inválido." });
      return;
    }
    if (wantsSlowmode && !slowmodeLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas mudanças de modo lento. Espere um minuto." });
      return;
    }
    if (wantsStage && !stageLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas mudanças no palco. Espere um minuto." });
      return;
    }
    let channel;
    if (name) {
      const renamed = await renameChannel(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId, name);
      if (!renamed.ok) return sendGroupError(res, renamed.error);
      channel = renamed.value;
    }
    if (wantsSlowmode) {
      const slowed = await setChannelSlowmode(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId, req.body.slowmodeMs);
      if (!slowed.ok) return sendGroupError(res, slowed.error);
      channel = slowed.value;
    }
    if (wantsStage) {
      const edited = await updateStage(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId, {
        ...(topic.value !== undefined ? { topic: topic.value } : {}),
        ...(description.value !== undefined ? { description: description.value } : {}),
        ...(typeof auto === "number" ? { autoPromoteMin: auto } : {}),
      });
      if (!edited.ok) return sendGroupError(res, edited.error);
      void notifyRoom(channelRoomName(req.params.channelId), "stage");
      const found = findChannelForMember(getDb(), req.auth!.subjectId, req.params.channelId);
      channel = found?.channel ?? channel;
    }
    if (!channel) {
      const found = findChannelForMember(getDb(), req.auth!.subjectId, req.params.channelId);
      channel = found?.channel;
    }
    res.json({ channel: { id: channel!.id, name: channel!.name, slowmodeMs: channel!.slowmodeMs ?? 0 } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/channels/:channelId   (só o Comandante)
groupsRouter.delete("/:groupId/channels/:channelId", requireAccount, async (req, res, next) => {
  try {
    const result = await deleteChannel(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId);
    if (!result.ok) return sendGroupError(res, result.error);

    await closeRoom(result.value.roomName);
    await getMessageStore().removeChannels([channelIdOfRoom(result.value.roomName)]);
    await removePollsOfChannels(getDb(), [channelIdOfRoom(result.value.roomName)]).catch(() => undefined);
    await removeEventsOfChannels(getDb(), [channelIdOfRoom(result.value.roomName)]).catch(() => undefined);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Webhooks de entrada (só o Comandante) -------------------------------------------------------------------------

const webhookLimiter = createRateLimiter({ max: 20, windowMs: 60 * 1000 });

/** O endereço que a pessoa cola no outro serviço. Só aparece ao criar ou gerar de novo. */
const webhookPath = (id: string, token: string): string => `/api/webhooks/${id}/${token}`;

// GET /api/groups/:groupId/webhooks
groupsRouter.get("/:groupId/webhooks", requireAccount, (req, res, next) => {
  try {
    const result = listWebhooks(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ webhooks: result.value, limits: WEBHOOK_LIMITS });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/channels/:channelId/webhooks  { name }  ->  { webhook, token, path }
groupsRouter.post("/:groupId/channels/:channelId/webhooks", requireAccount, async (req, res, next) => {
  try {
    if (!webhookLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Calma! Muitos pedidos de webhook em pouco tempo." });
      return;
    }
    const result = await createWebhook(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId, req.body?.name);
    if (!result.ok) return sendGroupError(res, result.error);
    res.status(201).json({ webhook: result.value.webhook, token: result.value.token, path: webhookPath(result.value.webhook.id, result.value.token) });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/webhooks/:webhookId/regenerate  ->  { webhook, token, path } (o token antigo para de valer)
groupsRouter.post("/:groupId/webhooks/:webhookId/regenerate", requireAccount, async (req, res, next) => {
  try {
    if (!webhookLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Calma! Muitos pedidos de webhook em pouco tempo." });
      return;
    }
    const result = await regenerateWebhook(getDb(), req.auth!.subjectId, req.params.groupId, req.params.webhookId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ webhook: result.value.webhook, token: result.value.token, path: webhookPath(result.value.webhook.id, result.value.token) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/webhooks/:webhookId
groupsRouter.delete("/:groupId/webhooks/:webhookId", requireAccount, async (req, res, next) => {
  try {
    const result = await deleteWebhook(getDb(), req.auth!.subjectId, req.params.groupId, req.params.webhookId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Palco (canais de palco) ----------------------------------------------------------------------------------

/** Acaba uma ação do palco: aplica quem fala no LiveKit (só `subjectId`, ou todos) e avisa a sala. Nunca lança. */
async function afterStageChange(groupId: string, channelId: string, subjectId?: string): Promise<void> {
  await applyStageAccess(getDb(), groupId, channelId, subjectId);
}

// POST /api/groups/:groupId/channels/:channelId/hand-raise   -> levanta a mão (entra no fim da fila). Convidados também podem.
groupsRouter.post("/:groupId/channels/:channelId/hand-raise", async (req, res, next) => {
  try {
    if (!handLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitos pedidos. Espere um minuto." });
      return;
    }
    const result = await raiseHand(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId);
    if (!result.ok) return sendGroupError(res, result.error);
    if (result.value.changed) void notifyRoom(channelRoomName(req.params.channelId), "stage");
    res.json({ ok: true, position: result.value.position });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/channels/:channelId/hand-raise   -> baixa a mão
groupsRouter.delete("/:groupId/channels/:channelId/hand-raise", async (req, res, next) => {
  try {
    if (!handLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitos pedidos. Espere um minuto." });
      return;
    }
    const result = await lowerHand(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId);
    if (!result.ok) return sendGroupError(res, result.error);
    if (result.value.changed) void notifyRoom(channelRoomName(req.params.channelId), "stage");
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/channels/:channelId/invite  { userId }   -> convida a falar ("stage.moderate")
groupsRouter.post("/:groupId/channels/:channelId/invite", requireAccount, async (req, res, next) => {
  try {
    const userId: unknown = req.body?.userId;
    if (typeof userId !== "string" || userId.length === 0 || userId.length > 80) {
      res.status(400).json({ error: "Pessoa inválida." });
      return;
    }
    if (!stageLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas ações no palco. Espere um minuto." });
      return;
    }
    const result = await inviteToStage(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId, userId);
    if (!result.ok) return sendGroupError(res, result.error);
    await afterStageChange(req.params.groupId, req.params.channelId, userId);
    res.json({ ok: true, changed: result.value.changed });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/channels/:channelId/invite/:userId   -> tira do palco (vira plateia).
// Para sair do palco, use o seu próprio id: não pede nenhuma permissão (convidados também podem).
groupsRouter.delete("/:groupId/channels/:channelId/invite/:userId", async (req, res, next) => {
  try {
    const actorId = req.auth!.subjectId;
    if (!stageLimiter.consume(actorId)) {
      res.status(429).json({ error: "Muitas ações no palco. Espere um minuto." });
      return;
    }
    const result = await removeFromStage(getDb(), actorId, req.params.groupId, req.params.channelId, req.params.userId);
    if (!result.ok) return sendGroupError(res, result.error);
    await afterStageChange(req.params.groupId, req.params.channelId, req.params.userId);
    res.json({ ok: true, changed: result.value.changed });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/channels/:channelId/close   -> fecha o palco: todos viram plateia, a fila zera ("stage.moderate")
groupsRouter.post("/:groupId/channels/:channelId/close", requireAccount, async (req, res, next) => {
  try {
    if (!stageLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas ações no palco. Espere um minuto." });
      return;
    }
    const result = await closeStage(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId);
    if (!result.ok) return sendGroupError(res, result.error);
    await afterStageChange(req.params.groupId, req.params.channelId);
    res.json({ ok: true, changed: result.value.changed });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/channels/:channelId/open   -> reabre um palco fechado ("stage.moderate")
groupsRouter.post("/:groupId/channels/:channelId/open", requireAccount, async (req, res, next) => {
  try {
    if (!stageLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas ações no palco. Espere um minuto." });
      return;
    }
    const result = await openStage(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId);
    if (!result.ok) return sendGroupError(res, result.error);
    await afterStageChange(req.params.groupId, req.params.channelId);
    res.json({ ok: true, changed: result.value.changed });
  } catch (err) {
    next(err);
  }
});

// ---- Convites (Comandante e Oficiais) -----------------------------------------------------------------------

function publicInvite(invite: { code: string; createdAt: number; expiresAt: number | null; maxUses: number | null; uses: number }) {
  const { code, createdAt, expiresAt, maxUses, uses } = invite;
  return { code, createdAt, expiresAt, maxUses, uses };
}

// GET /api/groups/:groupId/invites  -> { invites: [{ code, createdAt, expiresAt, maxUses, uses, canRevoke }] }
groupsRouter.get("/:groupId/invites", requireAccount, (req, res, next) => {
  try {
    const result = listInvites(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ invites: result.value.map((i) => ({ ...publicInvite(i), canRevoke: i.canRevoke })) });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/invites  { expiresIn?: "1h" | "1d" | "7d" | "never", maxUses?: number | null }
groupsRouter.post("/:groupId/invites", requireAccount, async (req, res, next) => {
  try {
    const options = parseInviteOptions(req.body);
    if (!options) {
      res.status(400).json({ error: `Opções de convite inválidas (validade: 1h, 1d, 7d ou never; usos: 1 a ${INVITE_LIMITS.maxUsesCap}).` });
      return;
    }
    const result = await createInvite(getDb(), req.auth!.subjectId, req.params.groupId, options);
    if (!result.ok) return sendGroupError(res, result.error);
    res.status(201).json({ invite: publicInvite(result.value) });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/invites/:code
groupsRouter.delete("/:groupId/invites/:code", requireAccount, async (req, res, next) => {
  try {
    const code = normalizeInviteCode(req.params.code);
    if (!code) {
      res.status(404).json({ error: "Convite não encontrado." });
      return;
    }
    const result = await revokeInvite(getDb(), req.auth!.subjectId, req.params.groupId, code);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Tripulação e cargos ------------------------------------------------------------------------

// GET /api/groups/:groupId/members  -> { members: [{ id, name, guest, role, avatar, banner, frame, badge, status, joinedAt, (só o Comandante: username, accountCreatedAt, origin), canKick, canDisconnect, canBan, canTransfer, canSetRole }] }
// Qualquer membro do grupo (inclusive convidado) vê a lista; os campos canKick/canSetRole dizem o que ELE pode fazer com cada pessoa.
groupsRouter.get("/:groupId/members", async (req, res, next) => {
  try {
    let rooms: Awaited<ReturnType<typeof getRoomSnapshot>> = [];
    try {
      rooms = await getRoomSnapshot();
    } catch (err) {
      // Quem está em chamada é só um complemento do status: sem o LiveKit a lista continua, só sem esse detalhe.
      console.error("Não consegui consultar o LiveKit (status dos membros):", err);
    }
    const hub = getChatHub();
    const result = listMembers(getDb(), req.auth!.subjectId, req.params.groupId, { rooms, isOnline: (id) => hub.count(id) > 0 });
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ members: result.value });
  } catch (err) {
    next(err);
  }
});

// ---- Cargos personalizados (só o Comandante) ---------------------------------------------------------------------
// Depois de mudar o que alguém pode na chamada, `applyGroupCallAccess` aplica na hora em quem já está conectado (melhor esforço).

const rolesLimiter = createRateLimiter({ max: 60, windowMs: 60 * 1000 });

function roleRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!rolesLimiter.consume(req.auth!.subjectId)) {
        res.status(429).json({ error: "Muitas mudanças de cargos seguidas. Aguarde um instante." });
        return;
      }
      await handler(req, res);
    } catch (err) {
      next(err);
    }
  };
}

// POST /api/groups/:groupId/roles  { name, color?, icon?, hoist?, mentionable?, permissions? }  -> { role }
groupsRouter.post("/:groupId/roles", requireAccount, roleRoute(async (req, res) => {
  const input = parseRoleInput(req.body, { create: true });
  if (typeof input === "string") {
    res.status(400).json({ error: input });
    return;
  }
  const result = await createRole(getDb(), req.auth!.subjectId, req.params.groupId, input);
  if (!result.ok) return sendGroupError(res, result.error);
  res.status(201).json({ role: result.value });
}));

// PATCH /api/groups/:groupId/roles/:roleId  (só os campos que mudam)  -> { role }
groupsRouter.patch("/:groupId/roles/:roleId", requireAccount, roleRoute(async (req, res) => {
  const input = parseRoleInput(req.body, { create: false });
  if (typeof input === "string") {
    res.status(400).json({ error: input });
    return;
  }
  const result = await updateRole(getDb(), req.auth!.subjectId, req.params.groupId, req.params.roleId, input);
  if (!result.ok) return sendGroupError(res, result.error);
  if (input.permissions !== undefined) void applyGroupCallAccess(getDb(), req.params.groupId);
  res.json({ role: result.value });
}));

// DELETE /api/groups/:groupId/roles/:roleId
groupsRouter.delete("/:groupId/roles/:roleId", requireAccount, roleRoute(async (req, res) => {
  const result = await deleteRole(getDb(), req.auth!.subjectId, req.params.groupId, req.params.roleId);
  if (!result.ok) return sendGroupError(res, result.error);
  void applyGroupCallAccess(getDb(), req.params.groupId);
  res.json({ ok: true });
}));

// PUT /api/groups/:groupId/roles-order  { ids: [...] }  (do mais alto ao mais baixo)  -> { roles }
groupsRouter.put("/:groupId/roles-order", requireAccount, roleRoute(async (req, res) => {
  const result = await reorderRoles(getDb(), req.auth!.subjectId, req.params.groupId, req.body?.ids);
  if (!result.ok) return sendGroupError(res, result.error);
  res.json({ roles: result.value });
}));

// PUT /api/groups/:groupId/everyone  { permissions: [...] }  -> { permissions }   (o que TODOS podem)
groupsRouter.put("/:groupId/everyone", requireAccount, roleRoute(async (req, res) => {
  const parsed = parsePermissionList(req.body?.permissions);
  if (typeof parsed === "string") {
    res.status(400).json({ error: parsed });
    return;
  }
  const result = await setEveryonePermissions(getDb(), req.auth!.subjectId, req.params.groupId, parsed);
  if (!result.ok) return sendGroupError(res, result.error);
  void applyGroupCallAccess(getDb(), req.params.groupId);
  res.json({ permissions: result.value });
}));

// PUT /api/groups/:groupId/members/:userId/roles  { roleIds: [...] }  -> { roleIds }   (cargos personalizados da pessoa)
groupsRouter.put("/:groupId/members/:userId/roles", requireAccount, roleRoute(async (req, res) => {
  const result = await setMemberCustomRoles(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId, req.body?.roleIds);
  if (!result.ok) return sendGroupError(res, result.error);
  void applyGroupCallAccess(getDb(), req.params.groupId);
  res.json({ roleIds: result.value });
}));

// PUT /api/groups/:groupId/members/:userId/role  { role: "moderator" | "member" }   (só o Comandante)
groupsRouter.put("/:groupId/members/:userId/role", requireAccount, async (req, res, next) => {
  try {
    const role = req.body?.role;
    if (!isAssignableRole(role)) {
      res.status(400).json({ error: 'Cargo inválido (use "moderator" ou "member").' });
      return;
    }
    const result = await setMemberRole(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId, role);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ role: result.value.role });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/members/:userId/disconnect   (Comandante e Oficiais, só em quem tem nível menor)
// EXPULSAR DA CHAMADA: desconecta a pessoa da sala em que estiver; ela continua na constelação e pode entrar de novo.
groupsRouter.post("/:groupId/members/:userId/disconnect", requireAccount, async (req, res, next) => {
  try {
    const result = disconnectFromCall(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId);
    if (!result.ok) return sendGroupError(res, result.error);

    const { removed, failed } = await removeSubjectFromRooms(result.value.roomNames, req.params.userId);
    if (removed === 0) {
      if (failed) res.status(502).json({ error: "Não consegui falar com o servidor de chamadas. Tente de novo." });
      else res.status(409).json({ error: "Essa pessoa não está em nenhuma chamada desta constelação." });
      return;
    }
    await recordCallDisconnect(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId); // só se mesmo desconectou
    res.json({ ok: true, disconnected: removed });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/members/:userId/mute   (Comandante e Oficiais, só em quem tem nível menor)
// MUTAR PARA TODOS: silencia o microfone da pessoa na chamada em que estiver (a mesma permissão de tirar da chamada).
// A pessoa continua na sala e pode ligar o microfone de novo.
groupsRouter.post("/:groupId/members/:userId/mute", requireAccount, async (req, res, next) => {
  try {
    const result = disconnectFromCall(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId);
    if (!result.ok) return sendGroupError(res, result.error);

    const { muted, failed, found } = await muteSubjectInRooms(result.value.roomNames, req.params.userId);
    if (!found) {
      if (failed) res.status(502).json({ error: "Não consegui falar com o servidor de chamadas. Tente de novo." });
      else res.status(409).json({ error: "Essa pessoa não está em nenhuma chamada desta constelação." });
      return;
    }
    if (muted === 0 && failed) {
      res.status(502).json({ error: "Não consegui mutar agora. Tente de novo." });
      return;
    }
    if (muted > 0) await recordCallMute(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId); // só se mesmo mutou
    res.json({ ok: true, muted });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/members/:userId   (Comandante e Oficiais, só em quem tem nível menor)
// EXPULSAR DA CONSTELAÇÃO: tira do grupo (e da chamada); só volta com um convite válido.
groupsRouter.delete("/:groupId/members/:userId", requireAccount, async (req, res, next) => {
  try {
    const result = await kickMember(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId);
    if (!result.ok) return sendGroupError(res, result.error);

    // Se a pessoa estava numa chamada de um canal do grupo, sai dela agora (melhor esforço: os dados já mudaram e ela
    // já não consegue pegar token novo para este grupo).
    await removeSubjectFromRooms(result.value.roomNames, req.params.userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/members/:userId/ban   (Comandante e Oficiais, só em contas de nível menor)
// BANIR: expulsa da constelação (e da chamada) e bloqueia a volta por convite enquanto estiver banido.
groupsRouter.post("/:groupId/members/:userId/ban", requireAccount, async (req, res, next) => {
  try {
    const result = await banMember(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId);
    if (!result.ok) return sendGroupError(res, result.error);
    await removeSubjectFromRooms(result.value.roomNames, req.params.userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/groups/:groupId/bans  -> { bans: [{ userId, name, bannedAt, bannedByName, canUnban }] }   (quem pode banir)
groupsRouter.get("/:groupId/bans", requireAccount, (req, res, next) => {
  try {
    const result = listBans(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ bans: result.value });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/bans/:userId   (desbanir; o Oficial só desfaz o que ele mesmo baniu ou o de quem está abaixo)
groupsRouter.delete("/:groupId/bans/:userId", requireAccount, async (req, res, next) => {
  try {
    const result = await unbanMember(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/transfer  { userId, confirmName }   (só o Comandante)
// Passa o comando para outra conta que já é membro. `confirmName` precisa ser o nome da constelação, exatamente.
groupsRouter.post("/:groupId/transfer", requireAccount, async (req, res, next) => {
  try {
    const userId = req.body?.userId;
    if (typeof userId !== "string" || userId.length === 0 || userId.length > 64) {
      res.status(400).json({ error: "Escolha quem vai assumir o comando." });
      return;
    }
    const result = await transferOwnership(getDb(), req.auth!.subjectId, req.params.groupId, userId, req.body?.confirmName);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true, formerOwnerRole: result.value.formerOwnerRole });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/members/:userId/timeout  { durationMs, reason? }   (quem tem "members.timeout", só em quem tem nível menor)
// TIMEOUT: a pessoa não escreve, não reage e não entra em chamadas até acabar (e sai da chamada em que estiver). Vale de 1 min a 28 dias.
const timeoutLimiter = createRateLimiter({ max: 60, windowMs: 60 * 1000 });
groupsRouter.post("/:groupId/members/:userId/timeout", requireAccount, async (req, res, next) => {
  try {
    if (!timeoutLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitos timeouts em pouco tempo. Espere um minuto." });
      return;
    }
    const result = await setMemberTimeout(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId, req.body?.durationMs, req.body?.reason);
    if (!result.ok) {
      if (result.error === "bad-input") {
        res.status(400).json({ error: `Duração inválida: use de ${TIMEOUT_LIMITS.minMs / 60_000} minuto a ${TIMEOUT_LIMITS.maxMs / 86_400_000} dias.` });
        return;
      }
      return sendGroupError(res, result.error);
    }
    await applyGroupCallAccess(getDb(), req.params.groupId); // tira a pessoa da chamada em que estiver
    res.json({ ok: true, until: result.value.until });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/members/:userId/timeout   (mesma permissão e regra de nível): acaba com o timeout antes da hora.
groupsRouter.delete("/:groupId/members/:userId/timeout", requireAccount, async (req, res, next) => {
  try {
    if (!timeoutLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitos timeouts em pouco tempo. Espere um minuto." });
      return;
    }
    const result = await clearMemberTimeout(getDb(), req.auth!.subjectId, req.params.groupId, req.params.userId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true, cleared: result.value.cleared });
  } catch (err) {
    next(err);
  }
});

// ---- AutoMod (quem tem "messages.moderate") -------------------------------------------------------------------------

const automodLimiter = createRateLimiter({ max: 30, windowMs: 60 * 1000 });

// GET /api/groups/:groupId/automod  -> { rules, held, limits }
groupsRouter.get("/:groupId/automod", requireAccount, (req, res, next) => {
  try {
    const held = listHeld(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!held.ok) return sendGroupError(res, held.error);
    const group = getDb().get().groups.find((g) => g.id === req.params.groupId)!;
    res.json({ rules: automodOf(group).rules, held: held.value, limits: AUTOMOD_LIMITS });
  } catch (err) {
    next(err);
  }
});

// PUT /api/groups/:groupId/automod/rules/:type  { enabled, action?, durationMs?, words?, allowedDomains?, count?, windowSec?, max?, hours? }
groupsRouter.put("/:groupId/automod/rules/:type", requireAccount, async (req, res, next) => {
  try {
    if (!isAutomodType(req.params.type)) {
      res.status(404).json({ error: "Regra desconhecida." });
      return;
    }
    if (!automodLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas mudanças no AutoMod. Espere um minuto." });
      return;
    }
    const result = await setAutomodRule(getDb(), req.auth!.subjectId, req.params.groupId, req.params.type, req.body);
    if (!result.ok) {
      if (result.error === "bad-input") {
        res.status(400).json({ error: "Configuração da regra inválida (confira os limites)." });
        return;
      }
      return sendGroupError(res, result.error);
    }
    res.json({ rule: result.value });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/automod/rules/:type  -> volta ao padrão (desligada)
groupsRouter.delete("/:groupId/automod/rules/:type", requireAccount, async (req, res, next) => {
  try {
    if (!isAutomodType(req.params.type)) {
      res.status(404).json({ error: "Regra desconhecida." });
      return;
    }
    if (!automodLimiter.consume(req.auth!.subjectId)) {
      res.status(429).json({ error: "Muitas mudanças no AutoMod. Espere um minuto." });
      return;
    }
    const result = await deleteAutomodRule(getDb(), req.auth!.subjectId, req.params.groupId, req.params.type);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/automod/held/:heldId/approve | reject
// Aprovar publica a mensagem retida no canal (como se a pessoa a tivesse mandado agora); recusar só descarta.
function heldDecision(approve: boolean) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!automodLimiter.consume(req.auth!.subjectId)) {
        res.status(429).json({ error: "Muitas decisões em pouco tempo. Espere um minuto." });
        return;
      }
      const actorId = req.auth!.subjectId;
      const found = findHeld(getDb(), actorId, req.params.groupId, req.params.heldId);
      if (!found.ok) return sendGroupError(res, found.error);
      let published = false;
      if (approve) {
        const posted = await postHeldMessage(getDb(), getMessageStore(), found.value);
        if (posted.ok) {
          published = true;
          announceNewMessage(posted.value.message, posted.value.recipients);
        }
        // A pessoa saiu do grupo ou o canal acabou: a mensagem não tem para onde ir e sai da fila mesmo assim.
      }
      const done = await finishHeld(getDb(), actorId, req.params.groupId, req.params.heldId, approve && published);
      if (!done.ok) return sendGroupError(res, done.error);
      res.json({ ok: true, published });
    } catch (err) {
      next(err);
    }
  };
}
groupsRouter.post("/:groupId/automod/held/:heldId/approve", requireAccount, heldDecision(true));
groupsRouter.post("/:groupId/automod/held/:heldId/reject", requireAccount, heldDecision(false));

// GET /api/groups/:groupId/audit?before=<id>&limit=<n>  -> { entries, hasMore }   (Comandante e Oficiais)
// Registro de moderação: do mais novo para o mais antigo. Guardamos só as últimas 300 entradas (AUDIT_LIMIT).
groupsRouter.get("/:groupId/audit", requireAccount, (req, res, next) => {
  try {
    const found = authorizedGroup(getDb().get().groups, req.auth!.subjectId, req.params.groupId, "audit.view");
    if (!found.ok) return sendGroupError(res, found.error);
    const num = (v: unknown): number | undefined => (typeof v === "string" && /^\d{1,9}$/.test(v) ? Number(v) : undefined);
    const page = readAudit(found.value.group, { before: num(req.query.before), limit: num(req.query.limit) ?? AUDIT_PAGE.default });
    res.json(page);
  } catch (err) {
    next(err);
  }
});

// PUT /api/groups/:groupId/nickname  { nickname: string | null }   (só conta, e só o próprio apelido)
// O apelido vale só nesta constelação (membros, chat, chamadas). Vazio ou null tira o apelido e volta o nome da conta.
const nicknameLimiter = createRateLimiter({ max: 15, windowMs: 10 * 60 * 1000 });
groupsRouter.put("/:groupId/nickname", requireAccount, async (req, res, next) => {
  try {
    const me = req.auth!.subjectId;
    if (!nicknameLimiter.consume(me)) {
      res.status(429).json({ error: "Muitas trocas de apelido. Tente de novo em alguns minutos." });
      return;
    }
    const nickname = parseNickname(req.body?.nickname);
    if (nickname === undefined) {
      res.status(400).json({ error: "Apelido inválido (use de 1 a 24 caracteres)." });
      return;
    }
    const result = await setNickname(getDb(), me, req.params.groupId, nickname);
    if (!result.ok) return sendGroupError(res, result.error);
    // Quem está numa chamada dessa constelação passa a aparecer com o apelido novo.
    const account = accountNameOf(getDb(), me);
    if (account) void updateLiveNames(getDb(), me, account);
    res.json({ nickname: result.value.nickname });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/leave   (qualquer membro, inclusive convidado; o Comandante não pode)
groupsRouter.post("/:groupId/leave", async (req, res, next) => {
  try {
    const result = await leaveGroup(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Acolhimento (tela de boas-vindas) ----------------------------------------------------------------------------

const welcomeLimiter = createRateLimiter({ max: 20, windowMs: 10 * 60 * 1000 });

function sendWelcomeError(res: Response, result: Extract<WelcomeResult<unknown>, { ok: false }>): void {
  if (result.error === "invalid") res.status(400).json({ error: result.message });
  else if (result.error === "duplicate") res.status(409).json({ error: "Você já respondeu o Acolhimento desta constelação." });
  else sendGroupError(res, result.error);
}

// GET /api/groups/:groupId/welcome  -> { welcome: {title, description, image, questions, canSkipAll} | null, pending, config? }
// Qualquer membro. `config` (com o cargo de cada opção) só vai para quem pode editar (o Comandante).
groupsRouter.get("/:groupId/welcome", (req, res) => {
  const group = getDb().get().groups.find((g) => g.id === req.params.groupId);
  const standing = group ? standingOf(group, req.auth!.subjectId) : null;
  if (!group || !standing) return sendGroupError(res, "not-found");
  res.json({
    welcome: memberWelcomeView(group),
    pending: welcomePending(group, req.auth!.subjectId),
    ...(can(standing, "group.edit") ? { config: group.welcomeScreen ?? null } : {}),
  });
});

// PUT /api/groups/:groupId/welcome  { enabled, title, description, image?, questions: [...] }   (só o Comandante)
groupsRouter.put("/:groupId/welcome", requireAccount, async (req, res, next) => {
  try {
    if (!welcomeLimiter.consume(`save:${req.auth!.subjectId}`)) return void res.status(429).json({ error: "Muitas alterações. Aguarde alguns minutos." });
    const result = await saveWelcomeScreen(getDb(), req.auth!.subjectId, req.params.groupId, req.body);
    if (!result.ok) return sendWelcomeError(res, result);
    res.json({ config: result.value });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/welcome/answers  { answers: { <perguntaId>: valor } } ou { skip: true }   (qualquer membro, uma vez)
// -> { channelId, roleIds }
groupsRouter.post("/:groupId/welcome/answers", async (req, res, next) => {
  try {
    if (!welcomeLimiter.consume(`answer:${req.auth!.subjectId}`)) return void res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
    const result = await submitWelcomeAnswers(getDb(), req.auth!.subjectId, req.params.groupId, req.body);
    if (!result.ok) return sendWelcomeError(res, result);
    res.json(result.value);
  } catch (err) {
    next(err);
  }
});

// GET /api/groups/:groupId/welcome/answers  -> { answers: [{ userId, name, at, skipped, answers: [{ question, answer }] }] }   (só o Comandante)
groupsRouter.get("/:groupId/welcome/answers", requireAccount, (req, res) => {
  const result = listWelcomeAnswers(getDb(), req.auth!.subjectId, req.params.groupId);
  if (!result.ok) return sendGroupError(res, result.error);
  res.json({ answers: result.value });
});
