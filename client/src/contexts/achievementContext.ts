import { createContext } from "react";

export interface AchievementValue {
  /** Conquistas ganhas que ainda não foram vistas na Coleção (selo "Novo"). */
  unseen: string[];
  /** Marca como vistas (sem ids = todas). */
  markSeen: (ids?: string[]) => void;
}

export const AchievementContext = createContext<AchievementValue>({ unseen: [], markSeen: () => {} });
