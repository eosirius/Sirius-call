import { useRoomContext } from "@livekit/components-react";
import { RoomEvent } from "livekit-client";
import { useEffect, useMemo, useState } from "react";
import { useCallSignals } from "../../hooks/useCallSignals";
import { BASIC_SOUNDS, EARNED_SOUND_LIST, boardSound, canUseSound, type BoardSound } from "../../lib/soundboard/catalog";
import { lockedHint } from "../../lib/soundboard/hints";
import { noteSoundPlayed, usableRecent, useRecentSounds } from "../../lib/soundboard/recent";
import { setBoardSettings, useBoardSettings } from "../../lib/soundboard/settings";
import { refreshSoundUnlocks, useSoundUnlocks } from "../../lib/soundboard/unlocks";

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

function SoundButton({ sound, locked, onPlay, onLockedTap }: { sound: BoardSound; locked: boolean; onPlay: () => void; onLockedTap: () => void }) {
  return (
    <button
      type="button"
      onClick={locked ? onLockedTap : onPlay}
      aria-label={locked ? `${sound.label}: som trancado, toque para ver como abrir` : `Tocar ${sound.label} para todos`}
      title={sound.label}
      className="relative flex flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className={`text-xl leading-none ${locked ? "opacity-35 grayscale" : ""}`} aria-hidden="true">
        {sound.emoji}
      </span>
      <span className={`w-full truncate text-center text-[10px] ${locked ? "text-gray-500" : "text-gray-300"}`}>{sound.label}</span>
      {locked && (
        <span className="absolute right-1 top-0.5 text-[10px] leading-none" aria-hidden="true">
          🔒
        </span>
      )}
    </button>
  );
}

/**
 * O soundboard dentro da bandeja de reações: sons curtos para soltar na sala (todo mundo ouve, e o emoji sobe na sua tela),
 * o volume e a chave "ouvir os efeitos dos outros". Os 12 básicos são livres; os outros abrem por conquistas fáceis (o servidor
 * diz quais já abriu; tocar um trancado mostra o que falta). Ouvir os sons dos outros é livre.
 */
export default function Soundboard() {
  const { playBoard } = useCallSignals();
  const settings = useBoardSettings();
  const canSpeak = useCanSpeak();
  const unlocks = useSoundUnlocks();
  const recentIds = useRecentSounds();
  const [hint, setHint] = useState<string | null>(null);
  const [showEarned, setShowEarned] = useState(true);

  useEffect(() => {
    void refreshSoundUnlocks();
  }, []);

  const byId = useMemo(() => new Map(unlocks.states.map((state) => [state.id, state])), [unlocks.states]);
  const openCount = EARNED_SOUND_LIST.filter((sound) => unlocks.unlocked.has(sound.id)).length;

  // Os últimos que soltei, só os que ainda posso tocar.
  const recent = usableRecent(recentIds, (id) => canUseSound(id, unlocks.unlocked))
    .map((id) => boardSound(id))
    .filter((sound): sound is BoardSound => sound !== null);

  function play(sound: BoardSound) {
    playBoard(sound.id);
    noteSoundPlayed(sound.id);
  }

  function tapLocked(sound: BoardSound) {
    const state = byId.get(sound.id);
    if (!state) {
      setHint(unlocks.loaded ? `${sound.label}: este som se abre com uma conquista.` : "Carregando as conquistas...");
      return;
    }
    const a = state.achievement;
    setHint(lockedHint(a.name, a.description, a.metric, a.progress, a.target, unlocks.guest));
  }

  return (
    <div role="group" aria-label="Efeitos sonoros" className="w-[min(19rem,calc(100vw-2rem))] border-t border-surface-600 pt-2">
      <p className="px-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Efeitos sonoros</p>
      {canSpeak ? (
        <>
          {recent.length > 0 && (
            <div role="group" aria-label="Tocados por último" className="mb-1.5">
              <p className="px-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Tocados por último</p>
              <div className="grid grid-cols-4 gap-1">
                {recent.map((sound) => (
                  <SoundButton key={sound.id} sound={sound} locked={false} onPlay={() => play(sound)} onLockedTap={() => undefined} />
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-4 gap-1">
            {BASIC_SOUNDS.map((sound) => (
              <SoundButton key={sound.id} sound={sound} locked={false} onPlay={() => play(sound)} onLockedTap={() => undefined} />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowEarned((value) => !value)}
            aria-expanded={showEarned}
            className="mt-2 flex w-full items-center justify-between rounded px-1 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-gray-400 outline-none transition hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span>Sons de conquistas</span>
            <span className="normal-case tracking-normal text-gray-400">
              {openCount} de {EARNED_SOUND_LIST.length} {showEarned ? "▾" : "▸"}
            </span>
          </button>
          {showEarned && (
            <div className="grid grid-cols-4 gap-1">
              {EARNED_SOUND_LIST.map((sound) => (
                <SoundButton
                  key={sound.id}
                  sound={sound}
                  locked={!unlocks.unlocked.has(sound.id)}
                  onPlay={() => play(sound)}
                  onLockedTap={() => tapLocked(sound)}
                />
              ))}
            </div>
          )}
          {hint && (
            <p role="status" className="mt-1.5 rounded bg-surface-800 px-2 py-1 text-xs text-gray-300">
              🔒 {hint}
            </p>
          )}
        </>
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
