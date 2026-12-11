import { useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import ParticipantTile from "./ParticipantTile";

interface ParticipantGridProps {
  /** Modo compacto: uma tira horizontal pequena, usada quando há uma tela em destaque. */
  compact?: boolean;
  /** Painel lateral estreito (chamada ao lado do chat, no computador): duas colunas fixas. */
  panel?: boolean;
}

// Uma tile por participante. Quem está sem câmera ligada vira um "placeholder" e mostra o avatar.
export default function ParticipantGrid({ compact = false, panel = false }: ParticipantGridProps) {
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);

  if (compact) {
    return (
      <section className="shrink-0 overflow-x-auto p-2">
        <div className="flex gap-2">
          {tracks.map((trackRef) => (
            <div key={trackRef.participant.identity} className="w-44 shrink-0">
              <ParticipantTile trackRef={trackRef} />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (panel) {
    return (
      <section className="min-h-0 flex-1 overflow-y-auto p-2">
        <div className="grid grid-cols-2 gap-2">
          {tracks.map((trackRef) => (
            <ParticipantTile key={trackRef.participant.identity} trackRef={trackRef} />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="flex-1 overflow-y-auto p-4">
      <div
        className="mx-auto grid max-w-6xl gap-3"
        // Colunas se ajustam sozinhas: 1 pessoa ocupa tudo, mais pessoas dividem o espaço
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))" }}
      >
        {tracks.map((trackRef) => (
          <ParticipantTile key={trackRef.participant.identity} trackRef={trackRef} />
        ))}
      </div>
    </section>
  );
}
