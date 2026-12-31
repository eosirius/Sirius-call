import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPushToTalk, loadPtt, pttSnapshot, subscribePtt, type PttSettings } from "../lib/voice/ptt";

/** As escolhas de "apertar para falar" deste aparelho (atualiza quando mudam em outra janela ou nas Configurações). */
export function usePttSettings(): PttSettings {
  const snapshot = useSyncExternalStore(subscribePtt, pttSnapshot, () => "");
  return useMemo(() => loadPtt(), [snapshot]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Liga a tecla de falar ao microfone da chamada. `canSpeak` diz se esta pessoa pode falar agora (cargo, palco, ensurdecido);
 * `setMic` abre ou fecha o microfone de verdade. Só escuta o teclado enquanto o modo está ligado.
 */
export function usePushToTalk(settings: PttSettings, canSpeak: () => boolean, setMic: (open: boolean) => Promise<void> | void): { isHeld: () => boolean } {
  const latest = useRef({ settings, canSpeak, setMic });
  latest.current = { settings, canSpeak, setMic };
  const controller = useMemo(
    () =>
      createPushToTalk({
        getSettings: () => latest.current.settings,
        canSpeak: () => latest.current.canSpeak(),
        setMic: (open) => latest.current.setMic(open),
      }),
    []
  );

  useEffect(() => {
    if (!settings.enabled) {
      controller.release();
      return;
    }
    const down = (e: KeyboardEvent) => {
      if (controller.keyDown(e)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (controller.keyUp(e)) e.preventDefault();
    };
    const away = () => controller.release();
    const hidden = () => {
      if (document.visibilityState !== "visible") controller.release();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
      document.removeEventListener("visibilitychange", hidden);
      controller.release();
    };
  }, [settings.enabled, controller]);

  useEffect(() => () => controller.dispose(), [controller]);
  return { isHeld: controller.isHeld };
}
