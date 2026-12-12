import { useIsMuted, useParticipants } from "@livekit/components-react";
import { Track, type Participant } from "livekit-client";
import { useMemo } from "react";
import { useMetadataRevision } from "../../hooks/useMetadataRevision";
import { avatarFromMetadata } from "../../lib/avatars/descriptor";
import { isPhoneScreenIdentity } from "../../lib/phoneScreen";
import { frameFromMetadata } from "../../lib/frames/catalog";
import Avatar from "../Avatar";
import { MicOffIcon } from "../icons";
import VoiceButton from "./VoiceButton";

function Row({ participant }: { participant: Participant }) {
  const micRef = useMemo(() => ({ participant, source: Track.Source.Microphone }), [participant]);
  const muted = useIsMuted(micRef);
  const name = participant.name || participant.identity;
  return (
    <li className="flex items-center gap-2 rounded-lg px-1.5 py-1">
      <Avatar
        avatar={avatarFromMetadata(participant.metadata)}
        name={name}
        frame={frameFromMetadata(participant.metadata)}
        className="h-7 w-7 text-[11px]"
      />
      <span className="min-w-0 flex-1 truncate text-sm">
        {name}
        {participant.isLocal && <span className="text-gray-400"> (você)</span>}
      </span>
      {muted && <MicOffIcon className="h-4 w-4 shrink-0 text-red-400" />}
      {!participant.isLocal && <VoiceButton identity={participant.identity} name={name} variant="row" />}
    </li>
  );
}

/** "Participantes (N)": quem está na chamada, com o avatar e o microfone mutado. Mostrada ao lado do chat. */
export default function ParticipantsList({ className = "" }: { className?: string }) {
  const participants = useParticipants().filter((p) => !isPhoneScreenIdentity(p.identity));
  // Redesenha quando alguém troca de avatar durante a chamada.
  useMetadataRevision();
  return (
    <section aria-label="Participantes" className={`flex min-h-0 flex-col border-t border-surface-600/50 ${className}`}>
      <h2 className="shrink-0 px-3 pb-1 pt-2 text-xs font-semibold text-gray-400">Participantes ({participants.length})</h2>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {participants.map((p) => (
          <Row key={p.identity} participant={p} />
        ))}
      </ul>
    </section>
  );
}
