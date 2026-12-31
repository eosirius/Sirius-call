// Aviso "Reconectando à chamada…": o LiveKit tenta voltar sozinho quando a internet oscila, e sem aviso a pessoa acha que
// o app travou. Só aparece se a reconexão passa de um instante (queda de meio segundo não pisca na tela). Sem importar o
// LiveKit: `state` é o texto do enum dele ("reconnecting" | "signalReconnecting" | "connected" | ...).

export const RECONNECT_NOTICE_DELAY_MS = 1200;

/** O estado do LiveKit é de reconexão? */
export function isReconnecting(state: unknown): boolean {
  return state === "reconnecting" || state === "signalReconnecting";
}

export interface ConnectionRoom {
  state: unknown;
  on: (event: string, listener: (state: unknown) => void) => unknown;
  off: (event: string, listener: (state: unknown) => void) => unknown;
}

export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
}

/**
 * Chama `onChange(true)` quando a sala fica reconectando por `delayMs` seguidos e `onChange(false)` quando volta (ou cai de
 * vez). Chama só quando o valor muda. Devolve a função que para de ouvir.
 */
export function watchReconnecting(
  room: ConnectionRoom,
  eventName: string,
  onChange: (reconnecting: boolean) => void,
  delayMs: number = RECONNECT_NOTICE_DELAY_MS,
  timers: Timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) }
): () => void {
  let shown = false;
  let pending: unknown = null;
  const set = (value: boolean) => {
    if (value === shown) return;
    shown = value;
    onChange(value);
  };
  const apply = (state: unknown) => {
    if (isReconnecting(state)) {
      if (pending === null && !shown) {
        pending = timers.setTimeout(() => {
          pending = null;
          set(true);
        }, delayMs);
      }
      return;
    }
    if (pending !== null) {
      timers.clearTimeout(pending);
      pending = null;
    }
    set(false);
  };
  const listener = (state: unknown) => apply(state);
  room.on(eventName, listener);
  apply(room.state);
  return () => {
    room.off(eventName, listener);
    if (pending !== null) timers.clearTimeout(pending);
    pending = null;
  };
}
