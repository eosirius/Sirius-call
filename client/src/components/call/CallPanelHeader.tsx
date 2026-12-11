import { useLocalParticipant, useParticipants } from "@livekit/components-react";
import { isPhoneScreenIdentity } from "../../lib/phoneScreen";
import ParticipantElapsed from "../ParticipantElapsed";

/** O topo do painel de chamada: o nome da sala, quantos estão nela e há quanto tempo eu estou. */
export default function CallPanelHeader({ title, className = "" }: { title: string; className?: string }) {
  const participants = useParticipants().filter((p) => !isPhoneScreenIdentity(p.identity));
  const { localParticipant } = useLocalParticipant();
  return (
    <header className={`shrink-0 px-3 py-2 ${className}`}>
      <h2 className="truncate text-sm font-semibold">
        {title} <span className="font-normal text-gray-400">• {participants.length} em chamada</span>
      </h2>
      <ParticipantElapsed participant={localParticipant} className="text-xs text-gray-400" />
    </header>
  );
}
