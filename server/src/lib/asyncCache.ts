/**
 * Guarda o resultado de uma consulta cara por alguns segundos.
 * Se várias pessoas pedirem ao mesmo tempo, só uma consulta de verdade é feita (as outras esperam por ela).
 * Falhas não ficam guardadas: o próximo pedido tenta de novo.
 */
export function createAsyncCache<T>(ttlMs: number, load: () => Promise<T>, now: () => number = Date.now) {
  let cached: { value: T; at: number } | null = null;
  let inFlight: Promise<T> | null = null;

  return function get(): Promise<T> {
    if (cached && now() - cached.at < ttlMs) return Promise.resolve(cached.value);
    if (inFlight) return inFlight;

    inFlight = load()
      .then((value) => {
        cached = { value, at: now() };
        return value;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}
