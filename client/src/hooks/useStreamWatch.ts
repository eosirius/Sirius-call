import { useCallback, useEffect, useRef, useState } from "react";
import { useRoomContext } from "@livekit/components-react";
import { RemoteTrackPublication, RoomEvent, Track, type Participant } from "livekit-client";
import {
  isWatching,
  leaveStream,
  NO_LEFT_STREAMS,
  rejoinStream,
  shouldForceUnsubscribe,
  type LeftStreams,
} from "../lib/streamWatch";

const SCREEN_SOURCES = [Track.Source.ScreenShare, Track.Source.ScreenShareAudio] as const;

/** Assina ou cancela o vídeo e o áudio da tela de quem transmite. Só quem é remoto tem o que assinar. */
function setScreenSubscribed(participant: Participant, subscribed: boolean): void {
  for (const source of SCREEN_SOURCES) {
    const publication = participant.getTrackPublication(source);
    if (publication instanceof RemoteTrackPublication) publication.setSubscribed(subscribed);
  }
}

/**
 * Sair e voltar a assistir à transmissão de alguém, sem sair da chamada de voz.
 *
 * "Sair" cancela a assinatura do vídeo e do áudio da tela no LiveKit: o servidor para de mandar esses dados,
 * então quem saiu também deixa de gastar internet e CPU com a transmissão. A voz continua normal.
 */
export function useStreamWatch() {
  const room = useRoomContext();
  const [left, setLeft] = useState<LeftStreams>(NO_LEFT_STREAMS);
  const leftRef = useRef(left);
  leftRef.current = left;

  useEffect(() => {
    // O LiveKit pode assinar de novo por conta própria (reconexão): respeitamos o que a pessoa escolheu.
    function onSubscribed(_track: unknown, publication: RemoteTrackPublication, participant: Participant) {
      if (!SCREEN_SOURCES.some((s) => s === publication.source)) return;
      if (shouldForceUnsubscribe(leftRef.current, participant.identity)) publication.setSubscribed(false);
    }
    // A transmissão acabou: a próxima do mesmo amigo volta a ser assistida.
    function onUnpublished(publication: { source: Track.Source }, participant: Participant) {
      if (publication.source === Track.Source.ScreenShare) {
        setLeft((current) => rejoinStream(current, participant.identity));
      }
    }
    function onDisconnected(participant: Participant) {
      setLeft((current) => rejoinStream(current, participant.identity));
    }

    room.on(RoomEvent.TrackSubscribed, onSubscribed);
    room.on(RoomEvent.TrackUnpublished, onUnpublished);
    room.on(RoomEvent.ParticipantDisconnected, onDisconnected);
    return () => {
      room.off(RoomEvent.TrackSubscribed, onSubscribed);
      room.off(RoomEvent.TrackUnpublished, onUnpublished);
      room.off(RoomEvent.ParticipantDisconnected, onDisconnected);
    };
  }, [room]);

  const leave = useCallback((participant: Participant) => {
    setLeft((current) => leaveStream(current, participant.identity));
    setScreenSubscribed(participant, false);
  }, []);

  const watch = useCallback((participant: Participant) => {
    setLeft((current) => rejoinStream(current, participant.identity));
    setScreenSubscribed(participant, true);
  }, []);

  const watching = useCallback((participant: Participant) => participant.isLocal || isWatching(left, participant.identity), [left]);

  return { watching, leave, watch };
}
