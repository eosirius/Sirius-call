import { useRef, useState } from "react";
import { VideoTrack, type TrackReference } from "@livekit/components-react";

interface ScreenShareStageProps {
  tracks: TrackReference[];
}

// Palco: mostra a tela compartilhada em destaque. Se houver mais de uma transmissão,
// aparece um seletor para escolher qual assistir.
export default function ScreenShareStage({ tracks }: ScreenShareStageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const current = tracks.find((t) => t.participant.identity === selectedId) ?? tracks[0];
  if (!current) return null;

  const sharerName = current.participant.name || current.participant.identity;
  const isMine = current.participant.isLocal;

  function goFullscreen() {
    containerRef.current?.requestFullscreen().catch(() => {
      // Alguns navegadores recusam; não é um problema.
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-4 pb-2">
      {tracks.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {tracks.map((t) => {
            const id = t.participant.identity;
            const active = id === current.participant.identity;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedId(id)}
                className={`rounded px-3 py-1 text-sm transition ${
                  active ? "bg-accent text-surface-900" : "bg-surface-600 hover:bg-surface-700"
                }`}
              >
                Tela de {t.participant.name || id}
              </button>
            );
          })}
        </div>
      )}

      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-black">
        {isMine ? (
          // Não exibimos a própria tela: evita o efeito espelho e poupa a máquina de decodificar o vídeo.
          <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
            <p className="text-lg font-semibold">Você está compartilhando sua tela</p>
            <p className="text-sm text-gray-400">Use o botão da barra abaixo para parar.</p>
          </div>
        ) : (
          <>
            <VideoTrack key={current.participant.identity} trackRef={current} className="h-full w-full object-contain" />
            <button
              type="button"
              onClick={goFullscreen}
              className="absolute right-2 top-2 rounded bg-black/60 px-2 py-1 text-xs transition hover:bg-black/80"
            >
              Tela cheia
            </button>
          </>
        )}

        <div className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-sm">
          Tela de {sharerName}
          {isMine && <span className="ml-1 text-xs text-gray-300">(você)</span>}
        </div>
      </div>
    </div>
  );
}
