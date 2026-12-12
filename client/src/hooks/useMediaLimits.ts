import { useEffect, useState } from "react";
import { fetchConfig } from "../lib/api";
import { DEFAULT_LIMITS, limitsFromConfig, type MediaLimits } from "../lib/chat/media";

let cached: MediaLimits | null = null;
let pending: Promise<MediaLimits> | null = null;

function load(): Promise<MediaLimits> {
  pending ??= fetchConfig()
    .then((config) => (cached = limitsFromConfig(config)))
    .catch(() => {
      pending = null; // tenta de novo na próxima vez; enquanto isso valem os padrões
      return DEFAULT_LIMITS;
    });
  return pending;
}

/** Os limites de foto e vídeo do servidor (uma consulta só por sessão). Até chegar, valem os padrões dele. */
export function useMediaLimits(): MediaLimits {
  const [limits, setLimits] = useState<MediaLimits>(cached ?? DEFAULT_LIMITS);
  useEffect(() => {
    let alive = true;
    void load().then((value) => alive && setLimits(value));
    return () => {
      alive = false;
    };
  }, []);
  return limits;
}
