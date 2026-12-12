import { useRef, useState } from "react";
import { VideoTrack, type TrackReference } from "@livekit/components-react";
import type { Participant } from "livekit-client";
import type { WatchMode } from "../lib/streamWatch";
import { pipSupported, togglePip, videoIn } from "../lib/call/pip";
import { PipIcon, ScreenShareIcon } from "./icons";

interface ScreenShareStageProps {
  tracks: TrackReference[];
  /** "ask" = o vídeo só é baixado depois do clique em Assistir; "auto" = abre sozinho. */
  mode: WatchMode;
  /** Estou assistindo a transmissão desta pessoa? (A minha própria conta como "sim".) */
  watching: (participant: Participant) => boolean;
  /** "Sair da transmissão": para de assinar a tela de quem transmite, sem sair da chamada de voz. */
  onLeave: (participant: Participant) => void;
  /** "Assistir": volta a assinar. */
  onWatch: (participant: Participant) => void;
}

function nameOf(participant: Participant): string {
  return participant.name || participant.identity;
}

// Palco: mostra a tela compartilhada em destaque. Se houver mais de uma transmissão,
// aparece um seletor para escolher qual assistir. Quem saiu de uma transmissão vê só um aviso pequeno
// com o botão "Assistir" (e a grade de pessoas ocupa o resto da tela).
export default function ScreenShareStage({ tracks, mode, watching, onLeave, onWatch }: ScreenShareStageProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const watched = tracks.filter((t) => watching(t.participant));
  const stopped = tracks.filter((t) => !watching(t.participant));

  // Não estou vendo nenhuma: só um cartão de aviso por transmissão, com o botão Assistir.
  // Nada de vídeo nem de áudio da tela é baixado enquanto isso (a prévia é só o aviso).
  if (watched.length === 0) {
    return (
      <div className="flex shrink-0 flex-col gap-2 px-1.5 pb-1 pt-1.5 sm:px-4 sm:pt-3">
        {stopped.map((t) => (
          <div
            key={t.participant.identity}
            className="flex items-center gap-3 rounded-xl bg-surface-800 px-4 py-3 ring-1 ring-surface-600"
          >
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-600 text-accent">
              <ScreenShareIcon />
            </span>
            <span className="min-w-0 flex-1 text-sm">
              <strong className="font-semibold">{nameOf(t.participant)}</strong> está transmitindo a tela
              <span className="block text-xs text-gray-400">
                {mode === "ask"
                  ? "Clique em Assistir para ver. O vídeo e o áudio só são baixados depois do clique."
                  : "Você saiu desta transmissão. Clique em Assistir para voltar."}
              </span>
            </span>
            <button
              type="button"
              onClick={() => onWatch(t.participant)}
              className="shrink-0 rounded-full bg-accent px-4 py-1.5 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover"
            >
              Assistir
            </button>
          </div>
        ))}
      </div>
    );
  }

  const current = watched.find((t) => t.participant.identity === selectedId) ?? watched[0];
  const sharerName = nameOf(current.participant);
  const isMine = current.participant.isLocal;

  function goFullscreen() {
    containerRef.current?.requestFullscreen().catch(() => {
      // Alguns navegadores recusam; não é um problema.
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-1.5 pb-1.5 sm:p-4 sm:pb-2">
      {(watched.length > 1 || stopped.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {watched.length > 1 &&
            watched.map((t) => {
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
                  Tela de {nameOf(t.participant)}
                </button>
              );
            })}
          {stopped.map((t) => (
            <button
              key={t.participant.identity}
              type="button"
              onClick={() => onWatch(t.participant)}
              className="rounded border border-dashed border-surface-600 px-3 py-1 text-sm text-gray-300 transition hover:bg-surface-700"
            >
              Assistir tela de {nameOf(t.participant)}
            </button>
          ))}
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
            {current.publication.track ? (
              <VideoTrack key={current.participant.identity} trackRef={current} className="h-full w-full object-contain" />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-gray-400">Carregando a transmissão...</div>
            )}
            <div className="absolute right-2 top-2 flex gap-1.5">
              {pipSupported() && (
                <button
                  type="button"
                  onClick={() => void togglePip(videoIn(containerRef.current))}
                  aria-label="Abrir a tela numa janela flutuante"
                  title="Janela flutuante: a tela continua por cima dos outros programas"
                  className="flex items-center gap-1 rounded bg-black/60 px-2 py-1 text-xs transition hover:bg-black/80"
                >
                  <PipIcon className="h-3.5 w-3.5" />
                  Janela
                </button>
              )}
              <button
                type="button"
                onClick={goFullscreen}
                className="rounded bg-black/60 px-2 py-1 text-xs transition hover:bg-black/80"
              >
                Tela cheia
              </button>
              <button
                type="button"
                onClick={() => onLeave(current.participant)}
                title="Para de receber esta transmissão. Você continua na chamada de voz."
                className="rounded bg-black/60 px-2 py-1 text-xs transition hover:bg-red-600"
              >
                Sair da transmissão
              </button>
            </div>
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
