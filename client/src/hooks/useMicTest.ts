import { useCallback, useEffect, useRef, useState } from "react";
import { levelToFraction, rmsLevel, smoothLevel } from "../lib/audio/level";
import { mediaProblem, type MediaProblem } from "../lib/media/errors";

export type MicTestState = "idle" | "starting" | "running" | "error";
/** O teste desliga sozinho (não deixa o microfone aberto sem querer). */
export const MIC_TEST_MAX_MS = 30_000;

/**
 * Abre o microfone escolhido só para medir o volume (nada é enviado nem gravado). `level` é a barra (0 a 1) e `peak` o maior
 * valor desde que o teste começou. Para sozinho depois de 30 s, ao esconder a aba ou ao sair da tela.
 */
export function useMicTest(deviceId: string | null) {
  const [state, setState] = useState<MicTestState>("idle");
  const [level, setLevel] = useState(0);
  const [peak, setPeak] = useState(0);
  const [problem, setProblem] = useState<MediaProblem | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current++;
    cleanup.current?.();
    cleanup.current = null;
    setState((s) => (s === "error" ? s : "idle"));
    setLevel(0);
  }, []);

  const start = useCallback(async () => {
    stop();
    const mine = ++run.current;
    setState("starting");
    setProblem(null);
    setPeak(0);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
      if (mine !== run.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(analyser);
      const buffer = new Float32Array(analyser.fftSize);
      let shown = 0;
      let top = 0;
      const timer = setInterval(() => {
        analyser.getFloatTimeDomainData(buffer);
        shown = smoothLevel(shown, levelToFraction(rmsLevel(buffer)));
        top = Math.max(top, shown);
        setLevel(shown);
        setPeak(top);
      }, 70);
      const limit = setTimeout(stop, MIC_TEST_MAX_MS);
      const onHidden = () => {
        if (document.visibilityState !== "visible") stop();
      };
      document.addEventListener("visibilitychange", onHidden);
      cleanup.current = () => {
        clearInterval(timer);
        clearTimeout(limit);
        document.removeEventListener("visibilitychange", onHidden);
        stream.getTracks().forEach((t) => t.stop());
        void context.close().catch(() => undefined);
      };
      setState("running");
    } catch (err) {
      if (mine !== run.current) return;
      setProblem(mediaProblem(err instanceof DOMException ? err.name : "", "microfone"));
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

  return { state, level, peak, problem, start, stop };
}
