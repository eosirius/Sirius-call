import type { Response } from "express";
import { Router } from "express";
import { getMessageStore } from "../chat/store.js";
import {
  channelIdOfRoom,
  createChannel,
  createGroup,
  deleteChannel,
  deleteGroup,
  GROUP_LIMITS,
  leaveGroup,
  listGroupsFor,
  type GroupError,
} from "../groups/groups.js";
import {
  createInvite,
  INVITE_LIMITS,
  listInvites,
  parseInviteOptions,
  revokeInvite,
  normalizeInviteCode,
} from "../groups/invites.js";
import { buildGroupViews } from "../groups/view.js";
import { sanitizeLabel } from "../lib/validate.js";
import { requireAccount } from "../middleware/requireSession.js";
import { closeRoom, getRoomSnapshot } from "../services/livekit.js";
import { getDb } from "../storage/database.js";

export const groupsRouter = Router();

const ERRORS: Record<GroupError, { status: number; message: string }> = {
  "not-found": { status: 404, message: "Grupo ou canal não encontrado." },
  forbidden: { status: 403, message: "Só quem criou o grupo pode fazer isso." },
  limit: {
    status: 409,
    message: `Limite atingido (até ${GROUP_LIMITS.groupsPerOwner} grupos por conta, ${GROUP_LIMITS.channelsPerGroup} canais por grupo e ${INVITE_LIMITS.activePerGroup} convites ativos por grupo).`,
  },
  "last-channel": { status: 409, message: "Um grupo precisa ter pelo menos um canal." },
  full: { status: 409, message: `Este grupo está cheio (até ${GROUP_LIMITS.membersPerGroup} pessoas).` },
  "owner-leave": { status: 409, message: "Quem criou o grupo não pode sair dele. Apague o grupo, se quiser encerrá-lo." },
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
  if (groups.length > 0) {
    try {
      rooms = await getRoomSnapshot();
    } catch (err) {
      // Quem está em cada canal é só um enfeite da lista: se o LiveKit não responder (chaves ou URL
      // erradas, instabilidade), os grupos continuam funcionando, só sem a presença. O erro vai para o log.
      console.error("Não consegui consultar o LiveKit (presença nos canais):", err);
    }
  }
  return buildGroupViews(groups, rooms, subjectId);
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

// POST /api/groups  { name }   (só conta)
groupsRouter.post("/", requireAccount, async (req, res, next) => {
  try {
    const name = sanitizeLabel(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "Nome do grupo inválido (use de 1 a 32 caracteres)." });
      return;
    }
    const result = await createGroup(getDb(), req.auth!.subjectId, name);
    if (!result.ok) return sendGroupError(res, result.error);

    const view = (await viewsFor(req.auth!.subjectId)).find((g) => g.id === result.value.id);
    res.status(201).json({ group: view });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId   (só o dono)
groupsRouter.delete("/:groupId", requireAccount, async (req, res, next) => {
  try {
    const result = await deleteGroup(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);

    // Desconecta quem ainda estava nos canais apagados.
    await Promise.all(result.value.roomNames.map(closeRoom));
    // As conversas dos canais apagados vão embora junto.
    await getMessageStore().removeChannels(result.value.roomNames.map(channelIdOfRoom));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/groups/:groupId/channels  { name }   (só o dono)
groupsRouter.post("/:groupId/channels", requireAccount, async (req, res, next) => {
  try {
    const name = sanitizeLabel(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "Nome do canal inválido (use de 1 a 32 caracteres)." });
      return;
    }
    const result = await createChannel(getDb(), req.auth!.subjectId, req.params.groupId, name);
    if (!result.ok) return sendGroupError(res, result.error);

    res.status(201).json({ channel: { id: result.value.id, name: result.value.name } });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/groups/:groupId/channels/:channelId   (só o dono)
groupsRouter.delete("/:groupId/channels/:channelId", requireAccount, async (req, res, next) => {
  try {
    const result = await deleteChannel(getDb(), req.auth!.subjectId, req.params.groupId, req.params.channelId);
    if (!result.ok) return sendGroupError(res, result.error);

    await closeRoom(result.value.roomName);
    await getMessageStore().removeChannels([channelIdOfRoom(result.value.roomName)]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Convites (só o dono) -----------------------------------------------------------------------

function publicInvite(invite: { code: string; createdAt: number; expiresAt: number | null; maxUses: number | null; uses: number }) {
  const { code, createdAt, expiresAt, maxUses, uses } = invite;
  return { code, createdAt, expiresAt, maxUses, uses };
}

// GET /api/groups/:groupId/invites
groupsRouter.get("/:groupId/invites", requireAccount, (req, res, next) => {
  try {
    const result = listInvites(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ invites: result.value.map(publicInvite) });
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

// POST /api/groups/:groupId/leave   (qualquer membro, inclusive convidado; o dono não pode)
groupsRouter.post("/:groupId/leave", async (req, res, next) => {
  try {
    const result = await leaveGroup(getDb(), req.auth!.subjectId, req.params.groupId);
    if (!result.ok) return sendGroupError(res, result.error);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
