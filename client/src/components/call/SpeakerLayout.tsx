import { useRoomContext, useTracks } from "@livekit/components-react";
import { RoomEvent, Track, type Participant } from "livekit-client";
import { useEffect, useRef, useState } from "react";
import { useStage } from "../../hooks/useStage";
import { isPhoneScreenIdentity } from "../../lib/phoneScreen";
import { setPinned, usePinned } from "../../lib/call/view";
import ParticipantTile from "../ParticipantTile";

/** Quem falou por último continua em destaque por pelo menos isto, para a tela não ficar pulando entre vozes. */
const HOLD_MS = 1500;

/**
 * Layout "orador": uma pessoa grande (a fixada; senão quem falou por último) e todos os outros numa tira embaixo.
 * Quem sou eu só vira destaque se mais ninguém estiver na chamada ou se eu o fixar.
 */
export default function SpeakerLayout() {
  const room = useRoomContext();
  const stage = useStage();
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]).filter((t) => !isPhoneScreenIdentity(t.participant.identity) && stage.onStage(t.participant.identity));
  const pinned = usePinned();
  const [speaker, setSpeaker] = useState<string | null>(null);
  const lastSwitch = useRef(0);

  useEffect(() => {
    function onSpeakers(speakers: Participant[]) {
      const next = speakers.find((p) => !p.isLocal);
      if (!next) return;
      const now = Date.now();
      if (now - lastSwitch.current < HOLD_MS) return;
      lastSwitch.current = now;
      setSpeaker(next.identity);
    }
    room.on(RoomEvent.ActiveSpeakersChanged, onSpeakers);
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, onSpeakers);
    };
  }, [room]);

  const present = (id: string | null) => (id && tracks.some((t) => t.participant.identity === id) ? id : null);
  const mainId =
    present(pinned) ?? present(speaker) ?? tracks.find((t) => !t.participant.isLocal)?.participant.identity ?? tracks[0]?.participant.identity ?? null;

  // A pessoa fixada saiu da chamada: o destaque volta a seguir quem fala.
  useEffect(() => {
    if (pinned && !tracks.some((t) => t.participant.identity === pinned)) setPinned(null);
  }, [pinned, tracks]);

  const main = tracks.find((t) => t.participant.identity === mainId);
  const others = tracks.filter((t) => t.participant.identity !== mainId);

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-2 p-1.5 sm:gap-3 sm:p-4">
      {main && (
        <div className="min-h-0 flex-1">
          <ParticipantTile key={main.participant.identity} trackRef={main} fill />
        </div>
      )}
      {others.length > 0 && (
        <div className="shrink-0 overflow-x-auto">
          <div className="flex gap-2">
            {others.map((t) => (
              <div key={t.participant.identity} className="w-32 shrink-0 sm:w-44">
                <ParticipantTile trackRef={t} />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
