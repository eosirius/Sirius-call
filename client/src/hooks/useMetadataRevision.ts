import { useRoomContext } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import { useEffect, useState } from "react";

/**
 * Faz o componente se redesenhar quando o servidor atualiza os dados de alguém na sala
 * (o avatar de quem trocou de foto durante a chamada). Precisa estar dentro do <LiveKitRoom>.
 */
export function useMetadataRevision(): number {
  const room = useRoomContext();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const bump = () => setRevision((n) => n + 1);
    room.on(RoomEvent.ParticipantMetadataChanged, bump);
    return () => {
      room.off(RoomEvent.ParticipantMetadataChanged, bump);
    };
  }, [room]);

  return revision;
}
