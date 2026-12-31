import { createContext } from "react";
import type { Channel, Group, StageQueueItem, StageRole } from "../lib/api";

/** O palco do canal em que estou na chamada (ou "inativo", quando o canal é comum, uma sala rápida ou uma ligação). */
export interface StageValue {
  /** A chamada atual é num canal de palco. */
  active: boolean;
  group: Group | null;
  channel: Channel | null;
  topic: string | null;
  description: string | null;
  closed: boolean;
  /** Minutos até promover sozinho quem espera na fila (0 = desligado). */
  autoPromoteMin: number;
  /** Meu papel (fora de um palco: "audience", sem significado). */
  myRole: StageRole;
  isModerator: boolean;
  isSpeaker: boolean;
  handRaised: boolean;
  /** Posso levantar a mão agora. */
  canRequest: boolean;
  queue: StageQueueItem[];
  /** Há uma ação em andamento (os botões esperam). */
  busy: boolean;
  /** O papel de quem tem esta identidade do LiveKit ("<id>.<sufixo>"). */
  roleOf: (identity: string) => StageRole;
  /** Esta pessoa aparece no palco (moderador ou speaker)? Fora de um palco todo mundo aparece. */
  onStage: (identity: string) => boolean;
  raise: () => void;
  lower: () => void;
  invite: (subjectId: string) => void;
  remove: (subjectId: string) => void;
  leave: () => void;
  close: () => void;
  open: () => void;
  /** Consulta o servidor de novo agora. */
  refresh: () => Promise<void>;
}

const noop = () => undefined;

export const INACTIVE_STAGE: StageValue = {
  active: false,
  group: null,
  channel: null,
  topic: null,
  description: null,
  closed: false,
  autoPromoteMin: 0,
  myRole: "audience",
  isModerator: false,
  isSpeaker: false,
  handRaised: false,
  canRequest: false,
  queue: [],
  busy: false,
  roleOf: () => "audience",
  onStage: () => true,
  raise: noop,
  lower: noop,
  invite: noop,
  remove: noop,
  leave: noop,
  close: noop,
  open: noop,
  refresh: async () => undefined,
};

export const StageContext = createContext<StageValue>(INACTIVE_STAGE);
