import { useCallback, useEffect, useState } from "react";
import { fetchAccount, type AccountOverview } from "../lib/api";

/** O que a aba Conta mostra (e-mail, celular, o que aguarda confirmação). `reload` consulta o servidor de novo. */
export function useAccount() {
  const [overview, setOverview] = useState<AccountOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setOverview(await fetchAccount());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar a conta.");
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { overview, error, reload };
}
