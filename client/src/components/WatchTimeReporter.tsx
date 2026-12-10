import { useEffect, useRef } from "react";
import { useRemoteParticipants } from "@livekit/components-react";
import { useAuth } from "../hooks/useAuth";
import { useStreamWatch } from "../hooks/useStreamWatch";
import { reportWatching } from "../lib/api";

const REPORT_EVERY_MS = 60_000;

/**
 * Avisa o servidor, a cada minuto, enquanto eu estiver assistindo a uma transmissão (conta para as conquistas).
 * Quem decide se o tempo vale é o servidor: ele confere que estou numa sala com mais gente e que alguém transmite ali.
 * Convidados não têm conquistas, então nem avisam. Fica dentro do <StreamWatchProvider>; não desenha nada.
 */
export default function WatchTimeReporter() {
  const { state } = useAuth();
  const remotes = useRemoteParticipants();
  const { watching } = useStreamWatch();
  const isAccount = state.status === "authenticated" && state.user.kind === "user";

  // O intervalo lê sempre o valor mais novo, sem precisar ser recriado a cada mudança.
  const isWatchingNow = remotes.some((p) => p.isScreenShareEnabled && watching(p));
  const latest = useRef(false);
  latest.current = isWatchingNow;

  useEffect(() => {
    if (!isAccount) return;
    const timer = window.setInterval(() => {
      if (latest.current) void reportWatching().catch(() => undefined);
    }, REPORT_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [isAccount]);

  return null;
}
