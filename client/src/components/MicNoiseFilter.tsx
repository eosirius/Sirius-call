import { useEffect } from "react";
import { useRoomContext } from "@livekit/components-react";
import { LocalAudioTrack, RoomEvent, Track } from "livekit-client";
import { useSettings } from "../hooks/useSettings";
import { applyNoiseFilter } from "../lib/audio/micNoiseFilter";
import { setNoiseFilterState } from "../lib/audio/noiseFilterStatus";

/**
 * Componente invisível (precisa do contexto do LiveKit): mantém o filtro de ruído avançado de
 * acordo com a Configuração. Aplica quando o microfone é publicado e quando a pessoa liga ou
 * desliga a opção. Trocar de microfone não exige nada daqui: o próprio filtro se refaz.
 */
export default function MicNoiseFilter() {
  const room = useRoomContext();
  const { devices } = useSettings();
  const wanted = devices.advancedNoiseFilter;

  useEffect(() => {
    function sync() {
      const track = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
      if (track instanceof LocalAudioTrack) void applyNoiseFilter(track, wanted);
    }

    sync(); // microfone que já estava publicado
    room.on(RoomEvent.LocalTrackPublished, sync); // microfone publicado depois (entrada na sala, ligar de novo)
    return () => {
      room.off(RoomEvent.LocalTrackPublished, sync);
    };
  }, [room, wanted]);

  // Ao sair da sala, a situação volta a "desligado" (a faixa e o filtro são encerrados pelo LiveKit).
  useEffect(() => () => setNoiseFilterState("off"), []);

  return null;
}
