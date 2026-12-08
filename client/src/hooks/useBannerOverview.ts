import { useCallback, useEffect, useState } from "react";
import { fetchBannerOverview, setProfileBanner, type BannerOverview } from "../lib/api";

/** Carrega os banners da conta (o que abriu, o próximo marco) e troca o banner escolhido. Só para contas. */
export function useBannerOverview(enabled: boolean) {
  const [overview, setOverview] = useState<BannerOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoadError(null);
    fetchBannerOverview()
      .then(setOverview)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Não foi possível carregar os banners."));
  }, []);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);

  /** Devolve o banner que o servidor guardou. */
  const choose = useCallback(async (banner: string | null): Promise<string | null> => {
    const saved = await setProfileBanner(banner);
    setOverview((current) => (current ? { ...current, banner: saved } : current));
    return saved;
  }, []);

  return { overview, loadError, reload: load, choose };
}
