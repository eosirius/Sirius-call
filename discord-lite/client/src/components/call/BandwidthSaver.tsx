import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, Track, VideoQuality, type RemoteTrackPublication } from "livekit-client";
import { useEffect, useRef } from "react";
import { useCallView } from "../../lib/call/view";

/**
 * Economia de dados: aplica, nas câmeras dos outros, o nível escolhido em Dados (normal, economia ou só áudio).
 * Mexe só nas câmeras; telas compartilhadas seguem o "assistir / sair da transmissão". Não renderiza nada.
 */
export default function BandwidthSaver() {
  const room = useRoomContext();
  const { bandwidth } = useCallView();
  // Só mexe nas câmeras se algum dia saiu do "normal": quem nunca usou isto fica exatamente como o LiveKit decide.
  const touched = useRef(false);
  // O que já foi pedido para cada câmera: eventos repetidos (alguém ligando o microfone, por exemplo) não reenviam nada.
  const applied = useRef(new WeakMap<RemoteTrackPublication, string>());

  useEffect(() => {
    if (bandwidth !== "normal") touched.current = true;
    if (!touched.current) return;

    function apply(pub: RemoteTrackPublication) {
      if (pub.source !== Track.Source.Camera) return;
      if (applied.current.get(pub) === bandwidth) return;
      applied.current.set(pub, bandwidth);
      try {
        if (bandwidth === "audio") {
          pub.setEnabled(false);
        } else {
          pub.setEnabled(true);
          pub.setVideoQuality(bandwidth === "saver" ? VideoQuality.LOW : VideoQuality.HIGH);
        }
      } catch {
        // A publicação pode ter acabado de sumir; a próxima mudança tenta de novo.
      }
    }
    function applyAll() {
      for (const participant of room.remoteParticipants.values()) {
        for (const pub of participant.videoTrackPublications.values()) apply(pub);
      }
    }

    applyAll();
    // Câmeras que ligam, chegam ou voltam depois também entram na regra.
    room.on(RoomEvent.TrackPublished, applyAll);
    room.on(RoomEvent.TrackSubscribed, applyAll);
    room.on(RoomEvent.ParticipantConnected, applyAll);
    room.on(RoomEvent.TrackUnmuted, applyAll);
    return () => {
      room.off(RoomEvent.TrackPublished, applyAll);
      room.off(RoomEvent.TrackSubscribed, applyAll);
      room.off(RoomEvent.ParticipantConnected, applyAll);
      room.off(RoomEvent.TrackUnmuted, applyAll);
    };
  }, [room, bandwidth]);

  return null;
}
