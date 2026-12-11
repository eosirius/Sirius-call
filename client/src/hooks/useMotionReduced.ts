import { useEffect, useState } from "react";

/** As animações decorativas estão paradas agora? (reduzir animações, modo desempenho ou preferência do sistema). */
function readReduced(): boolean {
  if (typeof document === "undefined") return false;
  const dataset = document.documentElement.dataset;
  if (dataset.bannerMotion === "off" || dataset.perf === "sharing") return true;
  if (dataset.motionForce === "on") return false; // a pessoa pediu para ignorar a preferência do sistema
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Diz se os banners e molduras estão parados por escolha da pessoa (ou do sistema). O CSS já respeita isso sozinho;
 * este hook serve só para avisar na tela de prévia por que o desenho não se mexe.
 */
export function useMotionReduced(): boolean {
  const [reduced, setReduced] = useState(readReduced);

  useEffect(() => {
    const update = () => setReduced(readReduced());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-banner-motion", "data-perf", "data-motion-force"] });
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    media?.addEventListener("change", update);
    update();
    return () => {
      observer.disconnect();
      media?.removeEventListener("change", update);
    };
  }, []);

  return reduced;
}
