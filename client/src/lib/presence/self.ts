import type { Presence } from "../api";
import { getNotifyPrefs } from "../notify/prefsStore";
import { isQuietNow } from "../notify/quiet";
import { quietWhileSharingSnapshot, silencedBySharing } from "../notify/sharingQuiet";

/**
 * O modo de status da própria pessoa, guardado aqui para quem está FORA do FriendsProvider poder consultar (o som de aviso e
 * o aviso nativo do app de computador). Quem escreve é o FriendsProvider, que lê o valor do servidor.
 */
let current: Presence = "online";

export function setSelfPresence(presence: Presence): void {
  current = presence;
}

export function getSelfPresence(): Presence {
  return current;
}

/** Estou transmitindo a tela agora? Quem escreve é o `SharePerfMode` (dentro da sala). */
let sharing = false;

export function setSelfSharing(value: boolean): void {
  sharing = value;
}

/** Não perturbar, Horário silencioso ou transmitindo a tela (se a pessoa não desligou a opção): nenhum som nem aviso nativo de mensagem. */
export function isDoNotDisturb(now: number = Date.now()): boolean {
  return current === "dnd" || isQuietNow(getNotifyPrefs().quiet, now) || silencedBySharing(sharing, quietWhileSharingSnapshot());
}
