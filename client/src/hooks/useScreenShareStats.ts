import { useEffect, useState } from "react";
import { useLocalParticipant } from "@livekit/components-react";
import { Track } from "livekit-client";
import { readEncoderStats, type EncoderStats, type StatsSample } from "../lib/screenShare/stats";

export type ScreenShareStatsState =
  | { status: "idle" }
  | { status: "unavailable" }
  | { status: "ready"; stats: EncoderStats };

/**
 * Lê, a cada poucos segundos, o que o codificador está fazendo com a sua transmissão de tela.
 * Só consulta enquanto `enabled` for true (menu aberto e compartilhando), para não gastar à toa.
 */
export function useScreenShareStats(enabled: boolean, intervalMs = 2000): ScreenShareStatsState {
  const { localParticipant } = useLocalParticipant();
  const [state, setState] = useState<ScreenShareStatsState>({ status: "idle" });

  useEffect(() => {
    if (!enabled) {
      setState({ status: "idle" });
      return;
    }

    let cancelled = false;
    let previous: StatsSample | null = null;

    async function poll() {
      const track = localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track;
      // O "sender" é o objeto do navegador que envia o vídeo; é dele que saem as estatísticas.
      const sender = (track as unknown as { sender?: RTCRtpSender } | undefined)?.sender;
      if (!sender) {
        if (!cancelled) setState({ status: "unavailable" });
        return;
      }

      try {
        const result = await readEncoderStats(sender, previous);
        if (cancelled) return;
        if (!result) {
          setState({ status: "unavailable" });
          return;
        }
        previous = result.sample;
        setState({ status: "ready", stats: result.stats });
      } catch {
        if (!cancelled) setState({ status: "unavailable" });
      }
    }

    void poll();
    const timer = setInterval(() => void poll(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enabled, intervalMs, localParticipant]);

  return state;
}
