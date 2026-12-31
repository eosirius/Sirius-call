import { useCallback, useEffect, useRef, useState } from "react";
import { mediaProblem, type MediaProblem } from "../lib/media/errors";

export type CameraTestState = "idle" | "starting" | "running" | "error";
/** A prévia desliga sozinha (não deixa a câmera ligada sem querer). */
export const CAMERA_TEST_MAX_MS = 60_000;

/** Abre a câmera escolhida só para a pessoa se ver (nada é enviado nem gravado). `stream` vai no <video>. */
export function useCameraTest(deviceId: string | null) {
  const [state, setState] = useState<CameraTestState>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current++;
    cleanup.current?.();
    cleanup.current = null;
    setStream(null);
    setState((s) => (s === "error" ? s : "idle"));
  }, []);

  const start = useCallback(async () => {
    stop();
    const mine = ++run.current;
    setState("starting");
    setProblem(null);
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId } } : true });
      if (mine !== run.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      const limit = setTimeout(stop, CAMERA_TEST_MAX_MS);
      const onHidden = () => {
        if (document.visibilityState !== "visible") stop();
      };
      document.addEventListener("visibilitychange", onHidden);
      cleanup.current = () => {
        clearTimeout(limit);
        document.removeEventListener("visibilitychange", onHidden);
        media.getTracks().forEach((t) => t.stop());
      };
      setStream(media);
      setState("running");
    } catch (err) {
      if (mine !== run.current) return;
      setProblem(mediaProblem(err instanceof DOMException ? err.name : "", "câmera"));
      setState("error");
    }
  }, [deviceId, stop]);

  useEffect(
    () => () => {
      run.current++;
      cleanup.current?.();
      cleanup.current = null;
    },
    []
  );

  return { state, stream, problem, start, stop };
}
