import { useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { useStage } from "../hooks/useStage";
import { isPhoneScreenIdentity } from "../lib/phoneScreen";
import ParticipantTile from "./ParticipantTile";

interface ParticipantGridProps {
  /** Modo compacto: uma tira horizontal pequena, usada quando há uma tela em destaque. */
  compact?: boolean;
  /** Painel lateral estreito (chamada ao lado do chat, no computador): duas colunas fixas. */
  panel?: boolean;
}

// Uma tile por participante. Quem está sem câmera ligada vira um "placeholder" e mostra o avatar.
export default function ParticipantGrid({ compact = false, panel = false }: ParticipantGridProps) {
  // A conexão de tela do app Android não é uma pessoa a mais: só o vídeo dela aparece, no palco.
  const stage = useStage();
  // Num canal de palco a grade mostra só quem está no palco (a plateia aparece na lista embaixo).
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]).filter((t) => !isPhoneScreenIdentity(t.participant.identity) && stage.onStage(t.participant.identity));

  if (compact) {
    return (
      <section className="shrink-0 overflow-x-auto p-1.5 sm:p-2">
        <div className="flex gap-2">
          {tracks.map((trackRef) => (
            <div key={trackRef.participant.identity} className="w-32 shrink-0 sm:w-44">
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

  // No celular: 1 ou 2 pessoas ocupam uma coluna cada linha; de 3 em diante, duas colunas com avatares menores,
  // para caber mais gente na tela sem rolar. A partir de `sm` as colunas se ajustam sozinhas, como antes.
  const dense = tracks.length >= 3;
  return (
    <section className="flex-1 overflow-y-auto p-1.5 sm:p-4">
      <div
        data-dense={dense}
        className={`group mx-auto grid max-w-6xl gap-2 sm:gap-3 ${
          dense ? "grid-cols-2" : "grid-cols-1"
        } sm:[grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))]`}
      >
        {tracks.map((trackRef) => (
          <ParticipantTile key={trackRef.participant.identity} trackRef={trackRef} />
        ))}
      </div>
    </section>
  );
}
