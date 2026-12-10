import { createContext } from "react";
import type { Participant } from "livekit-client";
import type { WatchMode } from "../lib/streamWatch";

export interface StreamWatchValue {
  mode: WatchMode;
  /** Estou recebendo a transmissão desta pessoa? (A minha própria conta como "sim".) */
  watching: (participant: Participant) => boolean;
  /** "Assistir": começa a receber o vídeo e o áudio da tela. */
  watch: (participant: Participant) => void;
  /** "Sair da transmissão": para de receber, sem sair da chamada de voz. */
  leave: (participant: Participant) => void;
}

export const StreamWatchContext = createContext<StreamWatchValue | null>(null);
