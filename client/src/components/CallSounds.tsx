import { useEffect } from "react";
import { useRoomContext } from "@livekit/components-react";
import { ConnectionState, DisconnectReason, RoomEvent, type RemoteParticipant } from "livekit-client";
import { isPhoneScreenIdentity } from "../lib/phoneScreen";
import { playSound } from "../lib/sounds/engine";

/** Entradas que chegam logo depois de conectar são quem já estava na sala, não gente nova. */
const SETTLE_MS = 1500;

/**
 * Componente invisível (precisa do contexto do LiveKit) que toca os sons da chamada:
 * você entrou, alguém entrou ou saiu, e você foi desconectado sem pedir.
 * Os sons de mutar, ensurdecer e compartilhar tocam nos próprios botões/hooks.
 */
export default function CallSounds() {
  const room = useRoomContext();

  useEffect(() => {
    let connectedAt = 0;

    function handleConnected() {
      connectedAt = Date.now();
      playSound("selfJoin");
    }
    function settled() {
      return connectedAt > 0 && Date.now() - connectedAt > SETTLE_MS;
    }
    function handlePeerJoined(participant: RemoteParticipant) {
      if (!isPhoneScreenIdentity(participant.identity) && settled()) playSound("peerJoin");
    }
    function handlePeerLeft(participant: RemoteParticipant) {
      if (!isPhoneScreenIdentity(participant.identity) && settled()) playSound("peerLeave");
    }
    function handleDisconnected(reason?: DisconnectReason) {
      // Sair pelo botão (ou trocar de canal) já toca o próprio som; aqui só quedas e remoções
      if (reason !== DisconnectReason.CLIENT_INITIATED) playSound("selfLeave");
    }

    // Se a sala já estava conectada quando este componente apareceu, o evento "Connected" já passou
    if (room.state === ConnectionState.Connected) handleConnected();

    room.on(RoomEvent.Connected, handleConnected);
    room.on(RoomEvent.ParticipantConnected, handlePeerJoined);
    room.on(RoomEvent.ParticipantDisconnected, handlePeerLeft);
    room.on(RoomEvent.Disconnected, handleDisconnected);
    return () => {
      room.off(RoomEvent.Connected, handleConnected);
      room.off(RoomEvent.ParticipantConnected, handlePeerJoined);
      room.off(RoomEvent.ParticipantDisconnected, handlePeerLeft);
      room.off(RoomEvent.Disconnected, handleDisconnected);
    };
  }, [room]);

  return null;
}
