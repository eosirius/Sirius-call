import {
  VideoTrack,
  isTrackReference,
  useIsMuted,
  useIsSpeaking,
  type TrackReferenceOrPlaceholder,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { useMemo } from "react";
import { useMetadataRevision } from "../hooks/useMetadataRevision";
import { avatarFromMetadata } from "../lib/avatars/descriptor";
import { frameFromMetadata } from "../lib/frames/catalog";
import Avatar from "./Avatar";
import { MicOffIcon } from "./icons";
import ParticipantElapsed from "./ParticipantElapsed";
import { StarMark } from "./Logo";
import VoiceButton from "./call/VoiceButton";

interface ParticipantTileProps {
  trackRef: TrackReferenceOrPlaceholder;
}

export default function ParticipantTile({ trackRef }: ParticipantTileProps) {
  const { participant } = trackRef;
  const isSpeaking = useIsSpeaking(participant);
  // Na versão atual, useIsMuted recebe uma referência de faixa. Basta o participante e a origem (microfone):
  // assim o ícone funciona mesmo quando a pessoa ainda não publicou o microfone.
  const micRef = useMemo(() => ({ participant, source: Track.Source.Microphone }), [participant]);
  const isMicMuted = useIsMuted(micRef);
  const name = participant.name || participant.identity;
  // O avatar vem do servidor (metadata do participante) e muda ao vivo quando a pessoa o troca.
  useMetadataRevision();
  const avatar = avatarFromMetadata(participant.metadata);
  const frame = frameFromMetadata(participant.metadata);

  return (
    <div
      className={`ui-tile group/tile relative aspect-video overflow-hidden rounded-xl bg-surface-800 transition-shadow duration-150 ${
        isSpeaking ? "speaking-glow" : "tile-rim"
      }`}
    >
      {isTrackReference(trackRef) && trackRef.publication.isSubscribed && !trackRef.publication.isMuted ? (
        <VideoTrack
          trackRef={trackRef}
          className="h-full w-full object-cover"
          // Espelha só o seu próprio vídeo, como nos apps de chamada
          style={participant.isLocal ? { transform: "scaleX(-1)" } : undefined}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Avatar avatar={avatar} name={name} frame={frame} animateFrame className="h-20 w-20 text-3xl max-sm:group-data-[dense=true]:h-11 max-sm:group-data-[dense=true]:w-11 max-sm:group-data-[dense=true]:text-lg sm:h-24 sm:w-24" />
        </div>
      )}

      {!participant.isLocal && <VoiceButton identity={participant.identity} name={name} variant="tile" />}

      {/* Estrelinha que pulsa enquanto a pessoa fala. */}
      {isSpeaking && <StarMark className="absolute right-2 top-2 h-6 w-6 animate-star-pulse" />}

      <div className="absolute bottom-1.5 left-1.5 flex max-w-[calc(100%-0.75rem)] items-center gap-1.5 rounded-md bg-surface-900/70 px-2 py-0.5 text-sm sm:bottom-2 sm:left-2 sm:max-w-[calc(100%-1rem)]">
        {isMicMuted && <MicOffIcon className="h-4 w-4 shrink-0 text-red-400" />}
        <span className="truncate">
          {name}
          {participant.isLocal && <span className="ml-1 text-xs text-gray-300">(você)</span>}
        </span>
        <ParticipantElapsed participant={participant} className="shrink-0 text-xs text-gray-300" />
      </div>
    </div>
  );
}
