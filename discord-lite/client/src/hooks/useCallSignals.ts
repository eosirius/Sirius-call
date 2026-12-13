import { useContext } from "react";
import { CallSignalsContext, type CallSignalsValue } from "../contexts/callSignalsContext";

/** Mão levantada e reações da chamada. Fora de uma chamada devolve valores vazios (nada acontece). */
export function useCallSignals(): CallSignalsValue {
  return useContext(CallSignalsContext);
}
