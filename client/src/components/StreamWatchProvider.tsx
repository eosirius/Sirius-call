import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useRoomContext } from "@livekit/components-react";
import { StreamWatchContext, type StreamWatchValue } from "../contexts/streamWatchContext";
import { StreamSubscriptions } from "../lib/streamSubscriptions";
import type { WatchMode } from "../lib/streamWatch";
import { playSound } from "../lib/sounds/engine";

interface StreamWatchProviderProps {
  mode: WatchMode;
  /** A sala foi aberta sem assinatura automática (modo "exigir clique" na hora de entrar). */
  manualConnect: boolean;
  /** Ensurdecido: sem sons de entrar/sair da transmissão. */
  deafened: boolean;
  children: ReactNode;
}

/**
 * Fica sempre montado dentro da sala (mesmo quando o chat de outro canal ocupa a tela), porque é ele que decide
 * quais telas chegam, e em salas sem assinatura automática também garante a voz de todos.
 */
export default function StreamWatchProvider({ mode, manualConnect, deafened, children }: StreamWatchProviderProps) {
  const room = useRoomContext();
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const modeAtStart = useRef(mode);

  const manager = useMemo(
    () =>
      new StreamSubscriptions({
        room,
        mode: modeAtStart.current,
        manualConnect,
        // Respeita "ensurdecer" e a configuração de efeitos sonoros (playSound já ignora se estiverem desligados).
        playSound: (name) => {
          if (!deafenedRef.current) playSound(name);
        },
      }),
    [room, manualConnect]
  );

  useEffect(() => manager.start(), [manager]);
  useEffect(() => manager.setMode(mode), [manager, mode]);

  const version = useSyncExternalStore(manager.subscribe, manager.getVersion);

  const value = useMemo<StreamWatchValue>(
    () => ({
      mode,
      watching: (participant) => manager.watching(participant),
      watch: (participant) => manager.watch(participant),
      leave: (participant) => manager.leave(participant),
    }),
    // `version` muda quando alguém entra ou sai de uma transmissão: os consumidores precisam redesenhar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [manager, mode, version]
  );

  return <StreamWatchContext.Provider value={value}>{children}</StreamWatchContext.Provider>;
}
