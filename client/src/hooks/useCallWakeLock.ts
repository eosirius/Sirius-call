import { useEffect } from "react";
import { keepScreenAwake } from "../lib/call/wakeLock";

/** Enquanto a chamada está aberta, a tela do aparelho não apaga sozinha. */
export function useCallWakeLock(): void {
  useEffect(() => {
    const keeper = keepScreenAwake();
    return () => {
      void keeper?.stop();
    };
  }, []);
}
