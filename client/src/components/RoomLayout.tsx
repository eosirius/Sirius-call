import { useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import ParticipantGrid from "./ParticipantGrid";
import ScreenShareStage from "./ScreenShareStage";

// Escolhe o layout da sala: só a grade, ou o palco com a tela em destaque e a grade em tira.
export default function RoomLayout() {
  const screenTracks = useTracks([Track.Source.ScreenShare]);
  const hasScreenShare = screenTracks.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {hasScreenShare && <ScreenShareStage tracks={screenTracks} />}
      <ParticipantGrid compact={hasScreenShare} />
    </div>
  );
}
