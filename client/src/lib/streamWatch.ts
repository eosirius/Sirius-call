// Quem eu estou assistindo. Regras puras (sem React nem LiveKit); `streamSubscriptions.ts` liga isso aos eventos da sala.
//
// Dois modos:
// - "ask" (padrão): nenhuma transmissão é baixada até eu clicar em "Assistir". `joined` guarda quem eu escolhi assistir.
// - "auto": assisto a tudo; `left` guarda de quem eu escolhi sair.
// Em ambos, a escolha vale só enquanto aquela transmissão durar: quando acaba, a próxima volta ao comportamento do modo.

export type WatchMode = "ask" | "auto";

export interface WatchState {
  readonly joined: ReadonlySet<string>;
  readonly left: ReadonlySet<string>;
}

export const INITIAL_WATCH_STATE: WatchState = { joined: new Set(), left: new Set() };

function without(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  if (!set.has(id)) return set;
  const next = new Set(set);
  next.delete(id);
  return next;
}

function withId(set: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return set.has(id) ? set : new Set(set).add(id);
}

function build(state: WatchState, joined: ReadonlySet<string>, left: ReadonlySet<string>): WatchState {
  return joined === state.joined && left === state.left ? state : { joined, left };
}

/** Devo estar recebendo a transmissão desta pessoa? */
export function isWatching(state: WatchState, mode: WatchMode, identity: string): boolean {
  return mode === "auto" ? !state.left.has(identity) : state.joined.has(identity);
}

/** Cliquei em "Assistir". */
export function watchStream(state: WatchState, identity: string): WatchState {
  return build(state, withId(state.joined, identity), without(state.left, identity));
}

/** Cliquei em "Sair da transmissão". */
export function leaveStream(state: WatchState, identity: string): WatchState {
  return build(state, without(state.joined, identity), withId(state.left, identity));
}

/** A transmissão acabou (ou a pessoa saiu da sala): esquece a escolha. */
export function streamEnded(state: WatchState, identity: string): WatchState {
  return build(state, without(state.joined, identity), without(state.left, identity));
}

/**
 * Troquei de "assistir automaticamente" para "exigir clique" no meio da chamada: o que eu já estou vendo continua
 * (senão a tela de quem eu assistia sumiria do nada). `sharing` = quem está transmitindo agora.
 */
export function keepWatchingWhenAskingFromNowOn(state: WatchState, sharing: readonly string[]): WatchState {
  const joined = new Set(sharing.filter((id) => !state.left.has(id)));
  return { joined, left: new Set() };
}

/** Troquei para "assistir automaticamente": as escolhas de "sair" feitas antes não valem mais. */
export function resetForAuto(state: WatchState): WatchState {
  return state.joined.size === 0 && state.left.size === 0 ? state : INITIAL_WATCH_STATE;
}
