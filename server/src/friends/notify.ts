import { getChatHub } from "../chat/hub.js";
import { getDb } from "../storage/database.js";
import { friendIdsOf } from "./friends.js";

/** Avisa os amigos (conectados agora) que algo mudou na lista deles: o app consulta de novo. Nunca falha. */
export function notifyFriendsOfPresence(subjectId: string): void {
  try {
    const friends = friendIdsOf(getDb(), subjectId);
    if (friends.length > 0) getChatHub().publish(friends, "friends", { reason: "presence" });
  } catch {
    // Sem aviso agora: a consulta periódica do app atualiza do mesmo jeito.
  }
}

/** Avisa as pessoas citadas (pedido novo, aceito, removido...) para o app delas atualizar a lista na hora. */
export function notifyFriendsChanged(ids: readonly string[], reason: string): void {
  try {
    getChatHub().publish(ids, "friends", { reason });
  } catch {
    // idem
  }
}
