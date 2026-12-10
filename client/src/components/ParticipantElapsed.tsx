import type { Participant } from "livekit-client";
import { useJoinedAt } from "../hooks/useJoinedAt";
import { useNow } from "../hooks/useNow";
import { describeElapsed, formatElapsed } from "../lib/callClock";

interface ParticipantElapsedProps {
  participant: Participant;
  className?: string;
}

/** Há quanto tempo a pessoa está na chamada ("12:34"). Só este pedacinho redesenha a cada segundo. */
export default function ParticipantElapsed({ participant, className = "" }: ParticipantElapsedProps) {
  const joinedAt = useJoinedAt(participant);
  const elapsed = useNow() - joinedAt;
  return (
    <span role="timer" aria-live="off" title={`Na chamada há ${describeElapsed(elapsed)}`} className={`tabular-nums ${className}`}>
      {formatElapsed(elapsed)}
    </span>
  );
}
