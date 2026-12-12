import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, Track, type RemoteParticipant } from "livekit-client";
import { useEffect, useRef } from "react";
import { useSettings } from "../../hooks/useSettings";
import { accountIdOfIdentity, DEFAULT_VOICE, useAllVoicePrefs } from "../../lib/voice/prefs";

interface Chain {
  src: MediaStreamAudioSourceNode;
  gain: GainNode;
  trackId: string;
}

type SinkContext = AudioContext & { setSinkId?: (id: string) => Promise<void> };

/**
 * Aplica, na chamada, o volume e o "mutar para mim" que a pessoa escolheu para cada participante.
 * Até 100% usa o volume do próprio LiveKit. Acima de 100% (amplificar) o LiveKit não alcança, então só nesse caso
 * a voz da pessoa passa por uma cadeia própria de Web Audio (ganho) e o elemento do LiveKit fica mudo para não ecoar.
 * Ensurdecer zera tudo, inclusive essa cadeia. Componente invisível: precisa ficar dentro do <LiveKitRoom>.
 */
export default function VoiceMixer({ deafened }: { deafened: boolean }) {
  const room = useRoomContext();
  const prefs = useAllVoicePrefs();
  const { devices } = useSettings();
  const outputId = devices.audiooutput;

  const ctxRef = useRef<SinkContext | null>(null);
  const chains = useRef(new Map<string, Chain>());
  // Quem já recebeu um volume nosso: ao voltar ao padrão, restauramos em vez de deixar o último valor.
  const touched = useRef(new Set<string>());

  useEffect(() => {
    function context(): SinkContext | null {
      if (ctxRef.current) return ctxRef.current;
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const created = new Ctor() as SinkContext;
      if (created.setSinkId && outputId) void created.setSinkId(outputId).catch(() => undefined);
      ctxRef.current = created;
      return created;
    }

    function dropChain(identity: string) {
      const chain = chains.current.get(identity);
      if (!chain) return;
      chain.src.disconnect();
      chain.gain.disconnect();
      chains.current.delete(identity);
    }

    function applyTo(p: RemoteParticipant) {
      const pref = prefs[accountIdOfIdentity(p.identity)] ?? DEFAULT_VOICE;
      const custom = pref !== DEFAULT_VOICE;
      if (!custom && !touched.current.has(p.identity)) return;
      touched.current.add(p.identity);

      const base = pref.muted ? 0 : Math.min(pref.volume, 1);
      const mic = p.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
      const boost = !pref.muted && pref.volume > 1 && !!mic;

      if (boost && mic) {
        const ctx = context();
        if (ctx) {
          let chain = chains.current.get(p.identity);
          if (chain && chain.trackId !== mic.id) {
            dropChain(p.identity);
            chain = undefined;
          }
          if (!chain) {
            const src = ctx.createMediaStreamSource(new MediaStream([mic]));
            const gain = ctx.createGain();
            src.connect(gain);
            gain.connect(ctx.destination);
            chain = { src, gain, trackId: mic.id };
            chains.current.set(p.identity, chain);
          }
          chain.gain.gain.value = deafened ? 0 : pref.volume;
          void ctx.resume().catch(() => undefined);
          p.setVolume(0, Track.Source.Microphone); // quem toca é a cadeia acima
        } else {
          p.setVolume(1, Track.Source.Microphone); // sem Web Audio: o máximo é 100%
        }
      } else {
        dropChain(p.identity);
        p.setVolume(base, Track.Source.Microphone);
      }
      p.setVolume(base, Track.Source.ScreenShareAudio);
    }

    function applyAll() {
      room.remoteParticipants.forEach(applyTo);
      for (const identity of [...chains.current.keys()]) if (!room.remoteParticipants.has(identity)) dropChain(identity);
    }

    // Saída de som escolhida nas configurações (a cadeia própria segue a mesma).
    const ctx = ctxRef.current;
    if (ctx?.setSinkId) void ctx.setSinkId(outputId ?? "").catch(() => undefined);

    applyAll();
    room.on(RoomEvent.ParticipantConnected, applyAll);
    room.on(RoomEvent.TrackSubscribed, applyAll);
    room.on(RoomEvent.TrackUnsubscribed, applyAll);
    return () => {
      room.off(RoomEvent.ParticipantConnected, applyAll);
      room.off(RoomEvent.TrackSubscribed, applyAll);
      room.off(RoomEvent.TrackUnsubscribed, applyAll);
    };
  }, [room, prefs, deafened, outputId]);

  // Ao sair da sala, desmonta tudo.
  useEffect(() => {
    const live = chains.current;
    return () => {
      live.forEach((chain) => {
        chain.src.disconnect();
        chain.gain.disconnect();
      });
      live.clear();
      void ctxRef.current?.close().catch(() => undefined);
      ctxRef.current = null;
    };
  }, []);

  return null;
}
