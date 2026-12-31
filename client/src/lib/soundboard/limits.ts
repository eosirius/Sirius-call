// Quem pode soltar um som e quando. Funções puras (o relógio entra como argumento), por isso o teste usa horas fixas.
// Duas barreiras: quem manda espera entre um som e outro, e quem recebe limita cada remetente e o total (um amigo com o dedo
// pesado, ou alguém com um cliente modificado, nunca consegue encher o ouvido da sala).

export const BOARD_LIMITS = {
  /** Espera de quem manda entre dois sons. */
  sendGapMs: 1500,
  /** Quem recebe: no máximo `perSender` sons de cada pessoa em `windowMs`, com `senderGapMs` entre eles. */
  perSender: 4,
  windowMs: 10_000,
  senderGapMs: 700,
  /** E no máximo `overall` sons de todo mundo juntos em `overallWindowMs`. */
  overall: 3,
  overallWindowMs: 2000,
} as const;

/** Pode mandar agora? `lastSentAt` = quando mandei o último (0 = nunca). */
export function canSend(lastSentAt: number, now: number): boolean {
  return now - lastSentAt >= BOARD_LIMITS.sendGapMs;
}

/** O porteiro de quem recebe. `accept(quem, agora)` devolve se o som deve tocar (e já conta). */
export function createReceiveGate(): { accept: (who: string, now: number) => boolean; forget: (who: string) => void } {
  const bySender = new Map<string, number[]>();
  let all: number[] = [];
  return {
    accept(who, now) {
      const mine = (bySender.get(who) ?? []).filter((t) => now - t < BOARD_LIMITS.windowMs);
      all = all.filter((t) => now - t < BOARD_LIMITS.overallWindowMs);
      const last = mine[mine.length - 1];
      if (last !== undefined && now - last < BOARD_LIMITS.senderGapMs) return false;
      if (mine.length >= BOARD_LIMITS.perSender) return false;
      if (all.length >= BOARD_LIMITS.overall) return false;
      mine.push(now);
      all.push(now);
      bySender.set(who, mine);
      return true;
    },
    forget(who) {
      bySender.delete(who);
    },
  };
}
