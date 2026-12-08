import { useCallback, useState } from "react";

/** Roda uma ação assíncrona (como enviar um formulário) controlando "carregando" e a mensagem de erro. */
export function useAsyncAction() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (action: () => Promise<void>, fallbackMessage: string) => {
    setError(null);
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackMessage);
    } finally {
      setLoading(false);
    }
  }, []);

  return { loading, error, run };
}
