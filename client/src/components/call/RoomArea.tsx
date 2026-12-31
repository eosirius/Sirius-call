import { lazy, Suspense } from "react";
import { useStage } from "../../hooks/useStage";
import RoomLayout from "../RoomLayout";
import ParticipantsList from "./ParticipantsList";

// O palco só é baixado quando o canal é de palco.
const StageRoom = lazy(() => import("./StageRoom"));

/**
 * O que ocupa a área da sala: a grade de participantes (e a lista, ao lado do chat) num canal comum, ou o palco
 * (tópico, speakers, fila e plateia) num canal de palco.
 */
export default function RoomArea({ panel }: { panel: boolean }) {
  const stage = useStage();
  if (stage.active) {
    return (
      <Suspense fallback={<div className="min-h-0 flex-1" aria-busy="true" />}>
        <StageRoom panel={panel} />
      </Suspense>
    );
  }
  return (
    <>
      <RoomLayout panel={panel} />
      {panel && <ParticipantsList className="hidden max-h-[40%] md:flex" />}
    </>
  );
}
