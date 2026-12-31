import { useMicTest } from "../../hooks/useMicTest";
import { isClipping, micVerdict } from "../../lib/audio/level";

/** "Testar microfone": uma barra que mexe com a sua voz e um veredito (baixo, bom ou estourando). Nada é enviado nem gravado. */
export default function MicTest({ deviceId }: { deviceId: string | null }) {
  const { state, level, peak, problem, start, stop } = useMicTest(deviceId);
  const running = state === "running" || state === "starting";
  const verdict = state === "idle" && peak > 0 ? micVerdict(peak) : null;
  return (
    <div className="mt-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (running ? stop() : void start())}
          aria-pressed={running}
          className="shrink-0 rounded bg-surface-600 px-3 py-1 text-xs transition hover:bg-surface-700 focus-visible:ring-2 focus-visible:ring-accent"
        >
          {running ? "Parar o teste" : "Testar microfone"}
        </button>
        <div
          role="meter"
          aria-label="Volume do microfone"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(level * 100)}
          className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-900"
        >
          <div className={`h-full rounded-full ${isClipping(level) ? "bg-red-400" : "bg-speaking"}`} style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
      </div>
      {state === "running" && <p className="mt-1 text-xs text-gray-400">Fale normalmente: a barra deve se mexer. Nada é enviado nem gravado.</p>}
      {state === "error" && problem && (
        <p role="alert" className="mt-1 text-xs text-red-400">
          {problem.text}
        </p>
      )}
      {verdict && <p className={`mt-1 text-xs ${verdict.tone === "ok" ? "text-accent" : verdict.tone === "none" ? "text-gray-400" : "text-amber-400"}`}>{verdict.text}</p>}
    </div>
  );
}
