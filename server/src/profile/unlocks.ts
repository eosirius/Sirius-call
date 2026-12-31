// Aviso de conquista nova: o servidor manda o evento SSE `achievement_unlocked` só para a própria pessoa, na hora em que
// ela ganha. O "Novo" (o que ainda não foi visto) fica na conta (`UserRecord.achievementsUnseen`), então quem estava
// offline também vê o selo depois. Nunca deixa uma falha daqui atrapalhar quem chamou.

import { getChatHub } from "../chat/hub.js";
import { unlockPayload } from "./achievements.js";

export const UNLOCK_EVENT = "achievement_unlocked";

/** Avisa `subjectId` (todas as abas abertas) de cada conquista nova. Devolve quantos eventos saíram. */
export function announceUnlocks(subjectId: string, ids: readonly string[]): number {
  let sent = 0;
  for (const id of ids) {
    const payload = unlockPayload(id);
    if (!payload) continue;
    try {
      sent += getChatHub().publish([subjectId], UNLOCK_EVENT, payload);
    } catch {
      // Sem conexão aberta ou falha de escrita: o selo Novo continua valendo.
    }
  }
  return sent;
}
