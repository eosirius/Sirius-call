import { useEffect, useState } from "react";
import { fetchConfig } from "../lib/api";

/** Os links de download dos apps que o servidor informa (null = não há). */
export interface AppDownloads {
  /** O instalador do app de computador (Windows). */
  desktop: string | null;
  /** O app Android (.apk). */
  android: string | null;
}

const NONE: AppDownloads = { desktop: null, android: null };

let cached: Promise<AppDownloads> | null = null;

/** Só links https chegam aos botões (o servidor já filtra, mas o client não confia em nada que vá para um href). */
function safeLink(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("https://") ? value : null;
}

/** Pergunta uma vez só. */
function loadDownloads(): Promise<AppDownloads> {
  cached ??= fetchConfig()
    .then((config) => ({ desktop: safeLink(config.desktopDownloadUrl), android: safeLink(config.androidDownloadUrl) }))
    .catch(() => {
      cached = null; // tenta de novo na próxima vez
      return NONE;
    });
  return cached;
}

export function useAppDownloads(): AppDownloads {
  const [downloads, setDownloads] = useState<AppDownloads>(NONE);
  useEffect(() => {
    let cancelled = false;
    void loadDownloads().then((value) => {
      if (!cancelled) setDownloads(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return downloads;
}
