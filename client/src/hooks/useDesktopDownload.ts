import { useEffect, useState } from "react";
import { fetchConfig } from "../lib/api";

let cached: Promise<string | null> | null = null;

/** O link de download do app de computador que o servidor informa (ou null se não houver). Pergunta uma vez só. */
function loadDesktopDownloadUrl(): Promise<string | null> {
  cached ??= fetchConfig()
    .then((config) => (typeof config.desktopDownloadUrl === "string" && config.desktopDownloadUrl.startsWith("https://") ? config.desktopDownloadUrl : null))
    .catch(() => {
      cached = null; // tenta de novo na próxima vez
      return null;
    });
  return cached;
}

export function useDesktopDownloadUrl(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadDesktopDownloadUrl().then((value) => {
      if (!cancelled) setUrl(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return url;
}
