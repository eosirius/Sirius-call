import { useCallback, useEffect, useState } from "react";
import {
  fetchCollection,
  removeBannerPhoto,
  setProfileBadge,
  setProfileBanner,
  setProfileFrame,
  uploadBannerPhoto,
  type Collection,
} from "../lib/api";

/**
 * Carrega a Coleção da conta (banners, molduras e idade da conta) e troca o que está em uso. Só para contas.
 * Cada função devolve o que o servidor guardou, para a tela do app (AuthProvider) acompanhar.
 */
export function useCollection(enabled: boolean) {
  const [collection, setCollection] = useState<Collection | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoadError(null);
    fetchCollection()
      .then(setCollection)
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Não foi possível carregar a coleção."));
  }, []);

  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);

  const chooseBanner = useCallback(async (banner: string | null): Promise<string | null> => {
    const saved = await setProfileBanner(banner);
    setCollection((c) => (c ? { ...c, banners: { ...c.banners, banner: saved } } : c));
    return saved;
  }, []);

  const uploadBanner = useCallback(async (photo: Blob): Promise<string> => {
    const { banner, photoKey } = await uploadBannerPhoto(photo);
    setCollection((c) => (c ? { ...c, banners: { ...c.banners, banner, photoKey } } : c));
    return banner;
  }, []);

  const deleteBannerPhoto = useCallback(async (): Promise<string | null> => {
    const banner = await removeBannerPhoto();
    setCollection((c) => (c ? { ...c, banners: { ...c.banners, banner, photoKey: null } } : c));
    return banner;
  }, []);

  const chooseFrame = useCallback(async (frame: string | null): Promise<string | null> => {
    const saved = await setProfileFrame(frame);
    setCollection((c) => (c ? { ...c, frames: { ...c.frames, frame: saved } } : c));
    return saved;
  }, []);

  const chooseBadge = useCallback(async (badge: string | null): Promise<string | null> => {
    const saved = await setProfileBadge(badge);
    setCollection((c) => (c ? { ...c, badges: { ...c.badges, badge: saved } } : c));
    return saved;
  }, []);

  return { collection, loadError, reload: load, chooseBanner, uploadBanner, deleteBannerPhoto, chooseFrame, chooseBadge };
}
