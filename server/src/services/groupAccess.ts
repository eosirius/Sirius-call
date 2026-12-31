import type { DbStore } from "../storage/database.js";
import type { GroupRecord } from "../storage/types.js";
import { channelRoomName } from "../groups/groups.js";
import { activeTimeout } from "../groups/moderation.js";
import { can, standingOf } from "../groups/roles.js";
import { syncParticipantAccess, type PublishAccess } from "./livekit.js";

/** O que o cargo da pessoa permite na chamada dos canais deste grupo, ou null se ela não é do grupo. */
export function callAccessOf(group: GroupRecord, subjectId: string, now: number = Date.now()): (PublishAccess & { connect: boolean }) | null {
  const standing = standingOf(group, subjectId);
  if (!standing) return null;
  // Em timeout não entra em chamada (e a chamada em que está é encerrada por applyGroupCallAccess).
  if (activeTimeout(group, subjectId, now)) return { connect: false, speak: false, video: false };
  return { connect: can(standing, "call.connect"), speak: can(standing, "call.speak"), video: can(standing, "call.video") };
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
    (id) => callAccessOf(group, id)
  );
}
