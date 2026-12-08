import { useCallback, useState } from "react";
import { applyBannerMotion, loadReduceBannerMotion, saveReduceBannerMotion } from "../lib/banners/motion";

/** A opção "reduzir animações dos banners": vale na hora, em todo o app, e fica salva neste navegador. */
export function useBannerMotion() {
  const [reduce, setReduce] = useState<boolean>(() => {
    const initial = loadReduceBannerMotion();
    applyBannerMotion(initial); // antes do primeiro desenho, para não piscar em movimento
    return initial;
  });

  const update = useCallback((next: boolean) => {
    setReduce(next);
    saveReduceBannerMotion(next);
    applyBannerMotion(next);
  }, []);

  return [reduce, update] as const;
}
