import { useParticipants } from "@livekit/components-react";
import { useStage } from "../../hooks/useStage";
import { isPhoneScreenIdentity } from "../../lib/phoneScreen";
import RoomLayout from "../RoomLayout";
import StageAudience from "./StageAudience";
import StageBar from "./StageBar";

/**
 * A sala de um canal de palco: o tópico no alto, quem está no palco (moderadores e speakers) no meio, e embaixo a fila e a plateia.
 * Carregada só quando o canal é de palco (React.lazy em RoomPage).
 */
export default function StageRoom({ panel }: { panel: boolean }) {
  const stage = useStage();
  const onStage = useParticipants().filter((p) => !isPhoneScreenIdentity(p.identity) && stage.onStage(p.identity));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <StageBar />
      {onStage.length === 0 ? (
        <div className="flex min-h-0 flex-1 items-center justify-center p-6 text-center text-sm text-gray-400">
          {stage.closed ? "O palco está fechado." : "Ninguém no palco ainda. Quando um moderador chamar alguém, a pessoa aparece aqui."}
        </div>
      ) : (
        <RoomLayout panel={panel} />
      )}
      <StageAudience />
    </div>
  );
}
