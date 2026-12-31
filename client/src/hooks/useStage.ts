import { useContext } from "react";
import { StageContext, type StageValue } from "../contexts/stageContext";

/** O palco da chamada em que estou. Fora de um canal de palco devolve um valor "inativo" (nada acontece). */
export function useStage(): StageValue {
  return useContext(StageContext);
}
