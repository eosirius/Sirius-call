import { useEffect, useRef } from "react";
import { channelSwitchRequest, type SwitchRequest } from "../lib/channelShortcut";
import { isMacPlatform } from "../lib/callShortcuts";
import { isTypingTarget } from "../lib/voice/ptt";

/** Alt+↑ / Alt+↓ (e Alt+Shift para só os não lidos) em qualquer tela do app. O chamador sabe qual é a lista e o canal aberto. */
export function useChannelSwitchShortcut(onSwitch: (request: SwitchRequest) => void): void {
  const latest = useRef(onSwitch);
  latest.current = onSwitch;
  useEffect(() => {
    const mac = isMacPlatform();
    function onKeyDown(e: KeyboardEvent) {
      const request = channelSwitchRequest(e, isTypingTarget(e.target), mac);
      if (request === null) return;
      // Com uma janela ou a busca abertas por cima, o atalho não mexe no que está atrás.
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      latest.current(request);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
