import { useRoomContext, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { useStreamWatch } from "../hooks/useStreamWatch";
import { isOwnPhoneScreen } from "../lib/phoneScreen";
import ParticipantGrid from "./ParticipantGrid";
import ScreenShareStage from "./ScreenShareStage";

// Escolhe o layout da sala: só a grade, ou o palco com a tela em destaque e a grade em tira.
// `panel`: a sala está num painel estreito ao lado do chat (a grade vira duas colunas).
export default function RoomLayout({ panel = false }: { panel?: boolean }) {
  // `onlySubscribed: false` mantém na lista a transmissão que eu parei de assistir (senão o botão "Assistir" sumiria junto).
  const room = useRoomContext();
  // A tela do meu próprio celular não entra no palco: assistir à própria tela seria um espelho infinito.
  const screenTracks = useTracks([Track.Source.ScreenShare], { onlySubscribed: false }).filter(
    (t) => !isOwnPhoneScreen(t.participant.identity, room.localParticipant.identity)
  );
  const { mode, watching, leave, watch } = useStreamWatch();
  const hasScreenShare = screenTracks.length > 0;
  // O palco só ocupa a tela se eu estiver vendo alguma transmissão (a minha própria também conta).
  const stageOpen = screenTracks.some((t) => watching(t.participant));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {hasScreenShare && <ScreenShareStage tracks={screenTracks} mode={mode} watching={watching} onLeave={leave} onWatch={watch} />}
      <ParticipantGrid compact={stageOpen} panel={panel && !stageOpen} />
    </div>
  );
}
