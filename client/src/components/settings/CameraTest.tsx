import { useEffect, useRef } from "react";
import { useCameraTest } from "../../hooks/useCameraTest";

/** "Ver minha câmera": a prévia (espelhada, como os outros veem você na chamada). Nada é enviado nem gravado. */
export default function CameraTest({ deviceId }: { deviceId: string | null }) {
  const { state, stream, problem, start, stop } = useCameraTest(deviceId);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current;
    if (el) el.srcObject = stream;
  }, [stream]);
  const running = state === "running" || state === "starting";
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => (running ? stop() : void start())}
        aria-pressed={running}
        className="rounded bg-surface-600 px-3 py-1 text-xs transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent"
      >
        {running ? "Fechar a prévia" : "Ver minha câmera"}
      </button>
      {stream && (
        <video ref={video} autoPlay muted playsInline aria-label="Prévia da sua câmera" className="mt-2 aspect-video w-full max-w-xs rounded-lg bg-surface-900 object-cover" style={{ transform: "scaleX(-1)" }} />
      )}
      {state === "running" && <p className="mt-1 text-xs text-gray-400">É assim que você aparece. Nada é enviado nem gravado.</p>}
      {state === "error" && problem && (
        <p role="alert" className="mt-1 text-xs text-red-400">
          {problem.text}
        </p>
      )}
    </div>
  );
}
