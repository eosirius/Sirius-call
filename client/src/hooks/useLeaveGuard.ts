import { useEffect } from "react";
import { blockUnload, shouldGuardUnload, useConfirmLeave } from "../lib/call/leaveGuard";
import { isDesktopApp } from "../lib/desktop";
import { getAndroidBridge } from "../lib/android";

/** Enquanto a sala está montada (a pessoa está numa chamada), o navegador pergunta antes de fechar ou recarregar a aba. */
export function useLeaveGuard(): void {
  const enabled = useConfirmLeave();
  useEffect(() => {
    if (!shouldGuardUnload(enabled, isDesktopApp() || getAndroidBridge() !== null)) return undefined;
    window.addEventListener("beforeunload", blockUnload);
    return () => window.removeEventListener("beforeunload", blockUnload);
  }, [enabled]);
}
