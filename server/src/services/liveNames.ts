import { nameInRoom } from "../groups/nicknames.js";
import type { DbStore } from "../storage/database.js";
import { updateLiveParticipantNames } from "./livekit.js";

/**
 * Atualiza, nas chamadas em andamento, o nome de quem acabou de trocar de nome ou de apelido: em cada sala vale o apelido
 * daquela constelação, ou o nome da conta. "Melhor esforço": se o LiveKit falhar, o nome novo vale na próxima entrada.
 */
export async function updateLiveNames(db: DbStore, subjectId: string, accountName: string): Promise<void> {
  await updateLiveParticipantNames(subjectId, (roomName) => nameInRoom(db, subjectId, roomName, accountName));
}
