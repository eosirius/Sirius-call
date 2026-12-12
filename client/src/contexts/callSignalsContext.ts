import { createContext } from "react";

/** Uma reação flutuando na tela de alguém. */
export interface FloatingReaction {
  key: number;
  identity: string;
  emoji: string;
}

export interface CallSignalsValue {
  /** Quem está com a mão levantada, na ordem em que levantou (o primeiro é o primeiro da fila). */
  hands: readonly string[];
  /** Minha mão está levantada? */
  myHand: boolean;
  toggleHand: () => void;
  /** Manda uma reação (um dos emojis de REACTION_EMOJIS). Sem efeito se for rápido demais. */
  react: (emoji: string) => void;
  reactions: readonly FloatingReaction[];
}

export const INERT_SIGNALS: CallSignalsValue = { hands: [], myHand: false, toggleHand: () => {}, react: () => {}, reactions: [] };

export const CallSignalsContext = createContext<CallSignalsValue>(INERT_SIGNALS);
