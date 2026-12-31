import { ParticipantEvent, type Participant } from "livekit-client";
import { useEffect, useState } from "react";

/** A qualidade da conexão de uma pessoa da chamada (texto do LiveKit), atualizada quando ele avisa. */
export function useConnectionQuality(participant: Participant): string {
  const [quality, setQuality] = useState<string>(participant.connectionQuality);
  useEffect(() => {
    setQuality(participant.connectionQuality);
    const onChange = (next: string) => setQuality(next);
    participant.on(ParticipantEvent.ConnectionQualityChanged, onChange);
    return () => {
      participant.off(ParticipantEvent.ConnectionQualityChanged, onChange);
    };
  }, [participant]);
  return quality;
}
