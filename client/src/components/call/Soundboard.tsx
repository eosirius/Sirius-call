import { useRoomContext } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import { useEffect, useState } from "react";
import { useCallSignals } from "../../hooks/useCallSignals";
import { BOARD_SOUNDS } from "../../lib/soundboard/catalog";
import { setBoardSettings, useBoardSettings } from "../../lib/soundboard/settings";

/** Eu posso falar nesta sala? (Quem não pode, como a plateia de um palco, não solta sons.) Atualiza quando o cargo muda ao vivo. */
function useCanSpeak(): boolean {
  const room = useRoomContext();
  const read = (): boolean => room.localParticipant.permissions?.canPublish !== false;
  const [can, setCan] = useState(read);
  useEffect(() => {
    const update = () => setCan(room.localParticipant.permissions?.canPublish !== false);
    update();
    room.on(RoomEvent.ParticipantPermissionsChanged, update);
    return () => {
      room.off(RoomEvent.ParticipantPermissionsChanged, update);
    };
  }, [room]);
  return can;
}

/**
 * O soundboard dentro da bandeja de reações: 12 sons curtos para soltar na sala (todo mundo ouve, e o emoji sobe na sua tela),
 * o volume e a chave "ouvir os efeitos dos outros". Os sons são sintetizados aqui (sem arquivos de áudio).
 */
export default function Soundboard() {
  const { playBoard } = useCallSignals();
  const settings = useBoardSettings();
  const canSpeak = useCanSpeak();

  return (
    <div role="group" aria-label="Efeitos sonoros" className="w-[min(19rem,calc(100vw-2rem))] border-t border-surface-600 pt-2">
      <p className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Efeitos sonoros</p>
      {canSpeak ? (
        <div className="grid grid-cols-4 gap-1">
          {BOARD_SOUNDS.map((sound) => (
            <button
              key={sound.id}
              type="button"
              onClick={() => playBoard(sound.id)}
              aria-label={`Tocar ${sound.label} para todos`}
              className="flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
            >
              <span className="text-xl leading-none" aria-hidden="true">
                {sound.emoji}
              </span>
              <span className="w-full truncate text-center text-[10px] text-gray-300">{sound.label}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="px-1 pb-1 text-xs text-gray-400">Você não pode falar nesta sala, então não pode soltar sons.</p>
      )}
      <div className="mt-2 flex items-center gap-2 px-1">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-gray-300">
          <span className="shrink-0">Volume</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(settings.volume * 100)}
            onChange={(e) => setBoardSettings({ volume: Number(e.target.value) / 100 })}
            aria-label="Volume dos efeitos sonoros"
            className="min-w-0 flex-1 accent-accent"
          />
        </label>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-gray-300">
          <input type="checkbox" checked={settings.listen} onChange={(e) => setBoardSettings({ listen: e.target.checked })} className="accent-accent" />
          Ouvir os outros
        </label>
      </div>
    </div>
  );
}
