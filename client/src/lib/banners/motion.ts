const STORAGE_KEY = "discord-lite:banner-motion";

/** true = o movimento dos banners está parado (a pessoa preferiu o visual estático). */
export function loadReduceBannerMotion(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "off";
  } catch {
    return false;
  }
}

export function saveReduceBannerMotion(reduce: boolean): void {
  try {
    if (reduce) localStorage.setItem(STORAGE_KEY, "off");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento: tudo bem, só não lembramos da escolha.
  }
}

/** O CSS (styles/index.css) para as animações quando <html data-banner-motion="off">. */
export function applyBannerMotion(reduce: boolean): void {
  if (typeof document === "undefined") return;
  if (reduce) document.documentElement.dataset.bannerMotion = "off";
  else delete document.documentElement.dataset.bannerMotion;
}
