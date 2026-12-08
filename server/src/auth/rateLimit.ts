/**
 * Limite de tentativas em memória: "no máximo `max` tentativas a cada `windowMs`".
 * Protege o login contra tentativa de adivinhar senha e o cadastro contra abuso.
 */
export interface RateLimiter {
  /** Registra uma tentativa. Devolve false se o limite já foi atingido (e a tentativa não conta). */
  consume(key: string, now?: number): boolean;
  /** Só pergunta se o limite foi atingido, sem registrar tentativa. */
  isLimited(key: string, now?: number): boolean;
  /** Zera a contagem (por exemplo, depois de um login certo). */
  reset(key: string): void;
}

export function createRateLimiter(options: { max: number; windowMs: number }): RateLimiter {
  const attempts = new Map<string, number[]>();

  function recent(key: string, now: number): number[] {
    const list = (attempts.get(key) ?? []).filter((t) => now - t < options.windowMs);
    if (list.length > 0) attempts.set(key, list);
    else attempts.delete(key);
    return list;
  }

  // Evita crescer sem fim se alguém inventar milhares de chaves diferentes.
  function prune(now: number): void {
    if (attempts.size < 5000) return;
    for (const key of attempts.keys()) recent(key, now);
  }

  return {
    consume(key, now = Date.now()) {
      prune(now);
      const list = recent(key, now);
      if (list.length >= options.max) return false;
      attempts.set(key, [...list, now]);
      return true;
    },
    isLimited(key, now = Date.now()) {
      return recent(key, now).length >= options.max;
    },
    reset(key) {
      attempts.delete(key);
    },
  };
}
