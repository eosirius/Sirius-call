import { useEffect, useRef, useState } from "react";
import { CHECK_EVERY_MS, entryOf, isNewVersion, shouldCheckNow } from "../lib/pwa/newVersion";

/** O endereço do script principal que ESTA aba carregou (null em desenvolvimento, onde não há `/assets/`). */
function loadedEntry(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]');
  return script?.getAttribute("src") ?? null;
}

/** `true` quando o servidor já publicou outra versão do site. Só em produção; erros de rede são ignorados. */
export function useNewVersion(): boolean {
  const [available, setAvailable] = useState(false);
  const lastCheck = useRef<number | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || typeof document === "undefined") return;
    const mine = loadedEntry();
    if (mine === null) return;
    let stopped = false;

    async function check() {
      lastCheck.current = Date.now();
      try {
        const res = await fetch("/", { cache: "no-store", headers: { Accept: "text/html" } });
        if (!res.ok) return;
        const latest = entryOf(await res.text());
        if (!stopped && isNewVersion(mine, latest)) setAvailable(true);
      } catch {
        // Sem rede ou servidor dormindo: tenta de novo no próximo ciclo.
      }
    }

    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible" && shouldCheckNow(Date.now(), lastCheck.current)) void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return available;
}
