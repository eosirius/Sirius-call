import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalParticipant, useRoomContext } from "@livekit/components-react";
import { RoomEvent, Track, type LocalTrackPublication } from "livekit-client";
import { getDesktopBridge, type ScreenSelection } from "../lib/desktop";
import { buildScreenShareOptions } from "../lib/screenShare/options";
import { playSound } from "../lib/sounds/engine";
import { DEFAULT_SCREEN_SHARE_PRESET, type ScreenSharePreset } from "../lib/screenShare/presets";

interface UseScreenShareParams {
  preset?: ScreenSharePreset;
  onError?: (message: string | null) => void;
}

/** Celulares e alguns navegadores não conseguem compartilhar tela. */
export function isScreenShareSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
}

/** Fechar a janela de escolha do navegador sem selecionar nada não é um erro de verdade. */
function isUserCancel(err: unknown): boolean {
  if (err instanceof DOMException) {
    return err.name === "NotAllowedError" || err.name === "AbortError";
  }
  return err instanceof Error && /permission denied|cancel/i.test(err.message);
}

export function useScreenShare({ preset = DEFAULT_SCREEN_SHARE_PRESET, onError }: UseScreenShareParams = {}) {
  const room = useRoomContext();
  const { localParticipant, isScreenShareEnabled } = useLocalParticipant();
  const [pending, setPending] = useState(false);
  // No app desktop não existe o seletor do Chrome: o Sirius-call mostra o dele antes de capturar.
  const [pickerOpen, setPickerOpen] = useState(false);
  const desktop = getDesktopBridge();

  // Som ao começar e ao encerrar a transmissão (inclusive quando ela acaba por fora, como
  // o botão "Parar compartilhamento" do sistema). O primeiro valor lido não toca nada.
  const wasSharing = useRef(isScreenShareEnabled);
  useEffect(() => {
    if (wasSharing.current === isScreenShareEnabled) return;
    wasSharing.current = isScreenShareEnabled;
    playSound(isScreenShareEnabled ? "shareStart" : "shareStop");
  }, [isScreenShareEnabled]);

  // Encerramento limpo: quando a transmissão acaba por fora (botão "Parar compartilhamento"
  // do navegador, janela fechada), o LiveKit despublica o vídeo. Aqui garantimos que o áudio
  // da tela também seja despublicado e que a captura seja liberada.
  useEffect(() => {
    function handleUnpublished(publication: LocalTrackPublication) {
      if (publication.source !== Track.Source.ScreenShare) return;
      const audio = localParticipant.getTrackPublication(Track.Source.ScreenShareAudio);
      if (audio?.track) {
        void localParticipant.unpublishTrack(audio.track, true);
      }
    }

    room.on(RoomEvent.LocalTrackUnpublished, handleUnpublished);
    return () => {
      room.off(RoomEvent.LocalTrackUnpublished, handleUnpublished);
    };
  }, [room, localParticipant]);

  const start = useCallback(
    async (audio = true) => {
      const { capture, publish } = buildScreenShareOptions(preset, { audio });
      await localParticipant.setScreenShareEnabled(true, capture, publish);
    },
    [localParticipant, preset]
  );

  const stop = useCallback(async () => {
    await localParticipant.setScreenShareEnabled(false);
  }, [localParticipant]);

  const toggle = useCallback(async () => {
    if (pending) return;
    setPending(true);
    try {
      onError?.(null);
      if (isScreenShareEnabled) {
        await stop();
      } else if (desktop) {
        setPickerOpen(true); // a captura começa em `confirmSource`, depois da escolha
      } else {
        await start();
      }
    } catch (err) {
      // Cancelar a escolha da tela é normal, então limpamos qualquer aviso em vez de mostrar erro.
      onError?.(
        isUserCancel(err)
          ? null
          : "Não foi possível compartilhar a tela. Tente de novo ou escolha outra janela."
      );
    } finally {
      setPending(false);
    }
  }, [pending, isScreenShareEnabled, desktop, start, stop, onError]);

  /** App desktop: a pessoa escolheu a tela/janela. O app guarda a escolha e o getDisplayMedia a usa. */
  const confirmSource = useCallback(
    async (selection: ScreenSelection) => {
      setPickerOpen(false);
      if (!desktop || pending) return;
      setPending(true);
      try {
        onError?.(null);
        if (!(await desktop.chooseScreenSource(selection))) throw new Error("source rejected");
        await start(selection.audio);
      } catch {
        // Aqui nenhuma janela do sistema foi fechada pela pessoa, então qualquer falha merece aviso.
        onError?.("Não foi possível compartilhar essa tela ou janela. Tente escolher de novo.");
      } finally {
        void desktop.chooseScreenSource(null).catch(() => undefined); // não deixa a escolha "pendurada"
        setPending(false);
      }
    },
    [desktop, pending, start, onError]
  );

  const closePicker = useCallback(() => setPickerOpen(false), []);

  return {
    isSharing: isScreenShareEnabled,
    isPending: pending,
    isSupported: isScreenShareSupported(),
    toggle,
    pickerOpen,
    closePicker,
    confirmSource,
  };
}
