import type { Presence } from "../api";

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

/** Não perturbar: nenhum som nem aviso nativo de mensagem. */
export function isDoNotDisturb(): boolean {
  return current === "dnd";
}
