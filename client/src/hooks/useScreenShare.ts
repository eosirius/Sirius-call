import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocalParticipant, useRoomContext } from "@livekit/components-react";
import { RoomEvent, Track, type LocalTrackPublication } from "livekit-client";
import { fetchScreenToken } from "../lib/api";
import { ANDROID_SCREEN_EVENT, getAndroidBridge, readAndroidScreenState, type AndroidScreenEventDetail, type AndroidScreenState } from "../lib/android";
import { getDesktopBridge, type ScreenSelection } from "../lib/desktop";
import { loopbackEnabled, startLoopbackTrack, stopLoopbackTrack } from "../lib/desktop/loopback";
import { looksLikeInstantRefusal, readSupportEnv, screenShareSupport, unsupportedMessage } from "../lib/screenShare/support";
import { buildScreenShareOptions } from "../lib/screenShare/options";
import { playSound } from "../lib/sounds/engine";
import { DEFAULT_SCREEN_SHARE_PRESET, type ScreenSharePreset } from "../lib/screenShare/presets";

interface UseScreenShareParams {
  preset?: ScreenSharePreset;
  onError?: (message: string | null) => void;
  /** Aviso neutro (não é erro): usado para explicar que este aparelho não consegue compartilhar a tela. */
  onNotice?: (message: string) => void;
}

/** Fechar a janela de escolha do navegador sem selecionar nada não é um erro de verdade. */
function isUserCancel(err: unknown): boolean {
  if (err instanceof DOMException) {
    return err.name === "NotAllowedError" || err.name === "AbortError";
  }
  return err instanceof Error && /permission denied|cancel/i.test(err.message);
}

export function useScreenShare({ preset = DEFAULT_SCREEN_SHARE_PRESET, onError, onNotice }: UseScreenShareParams = {}) {
  const room = useRoomContext();
  const { localParticipant, isScreenShareEnabled } = useLocalParticipant();
  const [pending, setPending] = useState(false);
  // No app desktop não existe o seletor do Chrome: o Sirius-call mostra o dele antes de capturar.
  const [pickerOpen, setPickerOpen] = useState(false);
  const desktop = getDesktopBridge();
  // No app Android a captura é do app nativo: ele publica a tela por uma conexão própria e avisa o estado por eventos.
  const android = getAndroidBridge();
  const [androidState, setAndroidState] = useState<AndroidScreenState>(() => readAndroidScreenState());
  const sharing = android ? androidState === "sharing" : isScreenShareEnabled;
  // Celulares e alguns navegadores não conseguem compartilhar tela: o botão continua lá e explica o motivo.
  const support = useMemo(() => screenShareSupport(readSupportEnv()), []);

  // Som ao começar e ao encerrar a transmissão (inclusive quando ela acaba por fora, como
  // o botão "Parar compartilhamento" do sistema). O primeiro valor lido não toca nada.
  const wasSharing = useRef(sharing);
  useEffect(() => {
    if (wasSharing.current === sharing) return;
    wasSharing.current = sharing;
    playSound(sharing ? "shareStart" : "shareStop");
  }, [sharing]);

  // App Android: o estado vem do app (o próprio Android pode parar a transmissão, pela notificação ou pela barra de status).
  const noticeRef = useRef({ onError, onNotice });
  noticeRef.current = { onError, onNotice };
  useEffect(() => {
    if (!android) return;
    setAndroidState(readAndroidScreenState());
    function handle(event: Event) {
      const detail = (event as CustomEvent<AndroidScreenEventDetail>).detail;
      if (!detail) return;
      if (detail.state === "idle" || detail.state === "starting" || detail.state === "sharing") {
        setAndroidState(detail.state);
      } else {
        setAndroidState("idle");
        if (detail.state === "denied") noticeRef.current.onNotice?.("Compartilhamento cancelado.");
        else noticeRef.current.onError?.(detail.message || "Não foi possível compartilhar a tela do celular.");
      }
    }
    window.addEventListener(ANDROID_SCREEN_EVENT, handle);
    return () => window.removeEventListener(ANDROID_SCREEN_EVENT, handle);
  }, [android]);

  // Saiu da chamada (ou trocou de canal): a tela do celular não fica no ar sem a chamada.
  useEffect(() => {
    return () => getAndroidBridge()?.stopScreenShare();
  }, []);

  // Encerramento limpo: quando a transmissão acaba por fora (botão "Parar compartilhamento"
  // do navegador, janela fechada), o LiveKit despublica o vídeo. Aqui garantimos que o áudio
  // da tela também seja despublicado e que a captura seja liberada.
  useEffect(() => {
    function handleUnpublished(publication: LocalTrackPublication) {
      if (publication.source !== Track.Source.ScreenShare) return;
      void stopLoopbackTrack(); // app Tauri: solta a captura do áudio do sistema (no-op fora dele)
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
      // App Tauri (Windows, experimental, desligado por padrão): se o navegador embutido não trouxe o áudio do sistema,
      // publica o que o app capturou por conta própria.
      if (audio && loopbackEnabled() && !localParticipant.getTrackPublication(Track.Source.ScreenShareAudio)?.track) {
        const track = await startLoopbackTrack();
        if (track) {
          await localParticipant.publishTrack(track, { source: Track.Source.ScreenShareAudio, name: "screen_share_audio" }).catch(() => undefined);
        }
      }
    },
    [localParticipant, preset]
  );

  const stop = useCallback(async () => {
    await localParticipant.setScreenShareEnabled(false);
  }, [localParticipant]);

  const toggle = useCallback(async () => {
    if (pending) return;
    if (android) {
      if (androidState !== "idle") {
        android.stopScreenShare();
        return;
      }
      setPending(true);
      try {
        onError?.(null);
        const { token, url } = await fetchScreenToken(room.name);
        setAndroidState("starting");
        android.startScreenShare(url, token);
      } catch (err) {
        setAndroidState("idle");
        onError?.(err instanceof Error && err.message ? err.message : "Não foi possível compartilhar a tela do celular.");
      } finally {
        setPending(false);
      }
      return;
    }
    if (!support.supported && !isScreenShareEnabled) {
      onError?.(null);
      onNotice?.(support.message);
      return;
    }
    setPending(true);
    const startedAt = performance.now();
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
      // Num celular, recusar na hora não é a pessoa cancelando: o navegador não sabe capturar a tela.
      const name = err instanceof Error ? err.name : "";
      if (support.supported && looksLikeInstantRefusal(support.platform, name, performance.now() - startedAt)) {
        onError?.(null);
        onNotice?.(unsupportedMessage(support.platform));
        return;
      }
      // Cancelar a escolha da tela é normal, então limpamos qualquer aviso em vez de mostrar erro.
      onError?.(
        isUserCancel(err)
          ? null
          : "Não foi possível compartilhar a tela. Tente de novo ou escolha outra janela."
      );
    } finally {
      setPending(false);
    }
  }, [pending, android, androidState, room, isScreenShareEnabled, desktop, start, stop, onError, onNotice, support]);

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
    isSharing: sharing,
    isPending: pending,
    isSupported: support.supported,
    /** Por que não dá para transmitir daqui (null quando dá). */
    unsupportedReason: support.supported ? null : support.message,
    toggle,
    pickerOpen,
    closePicker,
    confirmSource,
  };
}
