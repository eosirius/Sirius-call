import { useRoomContext } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import { useEffect, useState } from "react";
import { watchReconnecting, type ConnectionRoom } from "../../lib/call/connection";

/** "Reconectando à chamada…" no alto da tela enquanto o LiveKit tenta voltar (some sozinho quando volta). */
export default function ReconnectNotice() {
  const room = useRoomContext();
  const [reconnecting, setReconnecting] = useState(false);
  useEffect(() => watchReconnecting(room as unknown as ConnectionRoom, RoomEvent.ConnectionStateChanged, setReconnecting), [room]);
  if (!reconnecting) return null;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-amber-500/90 px-4 py-1.5 text-sm font-medium text-surface-900 shadow-lg">
      Reconectando à chamada…
    </div>
  );
}
