import type { DbStore } from "../storage/database.js";
import type { ChannelRecord, GroupRecord } from "../storage/types.js";
import { channelRoomName } from "../groups/groups.js";
import { activeTimeout } from "../groups/moderation.js";
import { can, standingOf } from "../groups/roles.js";
import { autoPromoteDue, isStageChannel, stageAccess, stageRoleOf, type StageRole } from "../groups/stage.js";
import { notifyRoom, syncParticipantAccess, type PublishAccess } from "./livekit.js";

/** O que o cargo da pessoa permite na chamada dos canais deste grupo, ou null se ela não é do grupo. */
export function callAccessOf(
  group: GroupRecord,
  subjectId: string,
  now: number = Date.now(),
  /** O canal da chamada. Num canal de palco, quem fala é decidido pelo papel no palco (groups/stage.ts), não por "call.speak". */
  channel?: ChannelRecord
): (PublishAccess & { connect: boolean; stageRole?: StageRole }) | null {
  const standing = standingOf(group, subjectId);
  if (!standing) return null;
  // Em timeout não entra em chamada (e a chamada em que está é encerrada por applyGroupCallAccess).
  if (activeTimeout(group, subjectId, now)) return { connect: false, speak: false, video: false };
  const base = { connect: can(standing, "call.connect"), speak: can(standing, "call.speak"), video: can(standing, "call.video") };
  if (channel && isStageChannel(channel)) {
    const role = stageRoleOf(group, channel, subjectId) ?? "audience";
    return { connect: base.connect, ...stageAccess(role, base), stageRole: role };
  }
  return base;
}

/**
 * Depois de mudar cargos (ou o que todos podem), aplica na hora a quem já está numa chamada deste grupo: perde falar/câmera/tela
 * ou é desconectado se perdeu o direito de entrar. Nunca lança; sem LiveKit vale na próxima entrada.
 */
export async function applyGroupCallAccess(db: DbStore, groupId: string): Promise<void> {
  const group = db.get().groups.find((g) => g.id === groupId);
  if (!group) return;
  await syncParticipantAccess(
    group.channels.map((c) => channelRoomName(c.id)),
    (id, room) => callAccessOf(group, id, Date.now(), group.channels.find((c) => channelRoomName(c.id) === room))
  );
}

/**
 * Depois de mudar quem fala no palco (convite, saída, fechar...), aplica na hora no LiveKit para quem já está na sala
 * (`subjectId`: só essa pessoa; sem ele, todos) e avisa a sala para os apps atualizarem o palco. Nunca lança.
 */
export async function applyStageAccess(db: DbStore, groupId: string, channelId: string, subjectId?: string): Promise<void> {
  const group = db.get().groups.find((g) => g.id === groupId);
  const channel = group?.channels.find((c) => c.id === channelId);
  if (!group || !channel) return;
  const room = channelRoomName(channel.id);
  await syncParticipantAccess([room], (id) => callAccessOf(group, id, Date.now(), channel), subjectId);
  await notifyRoom(room, "stage");
}

/**
 * Palcos com "promover automaticamente": promove quem esperou na fila o tempo combinado e aplica no LiveKit.
 * Chamada de tempos em tempos pelo servidor (index.ts). Devolve quantas pessoas foram promovidas. Nunca lança.
 */
export async function runStageAutoPromote(db: DbStore, now: number = Date.now()): Promise<number> {
  try {
    const done = await autoPromoteDue(db, now);
    let count = 0;
    for (const item of done) {
      for (const id of item.subjectIds) {
        await applyStageAccess(db, item.groupId, item.channelId, id);
        count += 1;
      }
    }
    return count;
  } catch {
    return 0;
  }
}
