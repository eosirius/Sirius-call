import {
  VideoTrack,
  isTrackReference,
  useIsMuted,
  useIsSpeaking,
  type TrackReferenceOrPlaceholder,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { useMemo, useRef } from "react";
import { useCallSignals } from "../hooks/useCallSignals";
import { useConnectionQuality } from "../hooks/useConnectionQuality";
import { qualityView } from "../lib/call/quality";
import { useMetadataRevision } from "../hooks/useMetadataRevision";
import { useStage } from "../hooks/useStage";
import { avatarFromMetadata } from "../lib/avatars/descriptor";
import { pipSupported, togglePip, videoIn } from "../lib/call/pip";
import { setCallView, setPinned, useCallView, usePinned } from "../lib/call/view";
import { frameFromMetadata } from "../lib/frames/catalog";
import Avatar from "./Avatar";
import { HandIcon, MicIcon, MicOffIcon, PinIcon, PipIcon, StageIcon } from "./icons";
import ParticipantElapsed from "./ParticipantElapsed";
import { StarMark } from "./Logo";
import VoiceButton from "./call/VoiceButton";

interface ParticipantTileProps {
  trackRef: TrackReferenceOrPlaceholder;
  /** Ocupa todo o espaço do pai (o destaque do layout orador) em vez de ter a proporção 16:9. */
  fill?: boolean;
}

const HOVER_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-full bg-surface-900/70 outline-none transition-opacity duration-150 hover:bg-surface-900 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent [@media(hover:none)]:opacity-100 opacity-0 group-hover/tile:opacity-100";

export default function ParticipantTile({ trackRef, fill = false }: ParticipantTileProps) {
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

  const quality = qualityView(useConnectionQuality(participant));
  const { hands, reactions } = useCallSignals();
  const stage = useStage();
  // Num palco: o selo de moderador ou de speaker ao lado do nome.
  const stageRole = stage.active ? stage.roleOf(participant.identity) : "audience";
  const { bandwidth } = useCallView();
  const pinned = usePinned();
  const box = useRef<HTMLDivElement>(null);
  const handAt = hands.indexOf(participant.identity);
  const mine = reactions.filter((r) => r.identity === participant.identity);
  // "Só áudio": as câmeras dos outros nem chegam; a tile mostra o avatar.
  const showVideo = isTrackReference(trackRef) && trackRef.publication.isSubscribed && !trackRef.publication.isMuted && !(bandwidth === "audio" && !participant.isLocal);
  const canPip = showVideo && pipSupported();
  const isPinned = pinned === participant.identity;

  return (
    <div
      ref={box}
      className={`ui-tile group/tile relative overflow-hidden rounded-xl bg-surface-800 transition-shadow duration-150 ${fill ? "h-full w-full" : "aspect-video"} ${
        isSpeaking ? "speaking-glow" : "tile-rim"
      }`}
    >
      {showVideo ? (
        <VideoTrack
          trackRef={trackRef}
          className="h-full w-full object-cover"
          // Espelha só o seu próprio vídeo, como nos apps de chamada
          style={participant.isLocal ? { transform: "scaleX(-1)" } : undefined}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Avatar
            avatar={avatar}
            name={name}
            frame={frame}
            animateFrame
            className={`${fill ? "h-28 w-28 text-4xl sm:h-32 sm:w-32" : "h-20 w-20 text-3xl max-sm:group-data-[dense=true]:h-11 max-sm:group-data-[dense=true]:w-11 max-sm:group-data-[dense=true]:text-lg sm:h-24 sm:w-24"}`}
          />
        </div>
      )}

      {!participant.isLocal && <VoiceButton identity={participant.identity} name={name} variant="tile" />}

      {/* Estrelinha que pulsa enquanto a pessoa fala. */}
      {isSpeaking && <StarMark className="absolute right-2 top-2 h-6 w-6 animate-star-pulse" />}

      {/* Ações da tile (aparecem ao passar o mouse; no toque ficam sempre à vista). */}
      <div className="absolute right-10 top-2 z-10 flex gap-1">
        {canPip && (
          <button
            type="button"
            onClick={() => void togglePip(videoIn(box.current))}
            aria-label={`Abrir o vídeo de ${name} numa janela flutuante`}
            title="Janela flutuante (imagem sobre imagem)"
            className={HOVER_BUTTON}
          >
            <PipIcon className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setPinned(isPinned ? null : participant.identity);
            if (!isPinned) setCallView({ layout: "speaker" });
          }}
          aria-label={isPinned ? `Soltar ${name} do destaque` : `Fixar ${name} em destaque`}
          aria-pressed={isPinned}
          title={isPinned ? "Soltar do destaque" : "Fixar em destaque"}
          className={`${HOVER_BUTTON} ${isPinned ? "!opacity-100 text-accent" : "text-ink"}`}
        >
          <PinIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Mão levantada: o número é a ordem da fila (só aparece quando há mais de uma). */}
      {handAt >= 0 && (
        <span
          role="img"
          aria-label={`${name} levantou a mão${hands.length > 1 ? ` (${handAt + 1}º)` : ""}`}
          className="absolute bottom-2 right-2 z-10 flex h-8 min-w-[2rem] items-center justify-center gap-1 rounded-full bg-accent px-2 text-surface-900 shadow-lg"
        >
          <HandIcon className="h-4 w-4" />
          {hands.length > 1 && <span className="text-xs font-bold leading-none">{handAt + 1}</span>}
        </span>
      )}

      {/* Reações subindo (só transform e opacity; param junto com as outras animações). */}
      {mine.length > 0 && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {mine.map((r) => (
            <span key={r.key} className="ui-float absolute bottom-6 text-3xl leading-none" style={{ left: `${20 + ((r.key * 37) % 60)}%` }}>
              {r.emoji}
            </span>
          ))}
        </div>
      )}

      <div className="absolute bottom-1.5 left-1.5 flex max-w-[calc(100%-3.5rem)] items-center gap-1.5 rounded-md bg-surface-900/70 px-2 py-0.5 text-sm sm:bottom-2 sm:left-2 sm:max-w-[calc(100%-4rem)]">
        {isMicMuted && <MicOffIcon className="h-4 w-4 shrink-0 text-red-400" />}
        {stageRole === "moderator" && (
          <span title="Moderador do palco" className="shrink-0 text-accent">
            <StageIcon className="h-4 w-4" />
            <span className="sr-only">Moderador do palco</span>
          </span>
        )}
        {stageRole === "speaker" && (
          <span title="Speaker" className="shrink-0 text-accent">
            <MicIcon className="h-4 w-4" />
            <span className="sr-only">Speaker</span>
          </span>
        )}
        <span className="truncate">
          {name}
          {participant.isLocal && <span className="ml-1 text-xs text-gray-300">(você)</span>}
        </span>
        <ParticipantElapsed participant={participant} className="shrink-0 text-xs text-gray-300" />
        {quality && (
          <span
            role="img"
            aria-label={quality.label}
            title={quality.label}
            className={`shrink-0 items-end gap-px ${quality.tone} ${quality.alert ? "flex" : "hidden group-hover/tile:flex group-focus-within/tile:flex"}`}
          >
            {[1, 2, 3].map((n) => (
              <span key={n} aria-hidden="true" className={`w-[3px] rounded-sm bg-current ${n <= quality.bars ? "" : "opacity-25"}`} style={{ height: 4 + n * 3 }} />
            ))}
          </span>
        )}
      </div>
    </div>
  );
}
