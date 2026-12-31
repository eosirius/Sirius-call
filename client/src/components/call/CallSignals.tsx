import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, type RemoteParticipant } from "livekit-client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CallSignalsContext, type CallSignalsValue, type FloatingReaction } from "../../contexts/callSignalsContext";
import { decodeSignal, encodeSignal, REACTION_EMOJIS, SIGNAL_TOPIC, type Signal } from "../../lib/call/signals";
import { playSound } from "../../lib/sounds/engine";
import { boardSound, EARNED_IDS, isBoardId } from "../../lib/soundboard/catalog";
import { playBoardSoundReady, preloadBoardSounds } from "../../lib/soundboard/engine";
import { canSend, createReceiveGate } from "../../lib/soundboard/limits";
import { getBoardSettings } from "../../lib/soundboard/settings";
import { isSoundOpen, refreshSoundUnlocks } from "../../lib/soundboard/unlocks";
import { accountIdOfIdentity, getVoicePref } from "../../lib/voice/prefs";

/** Quanto uma reação fica flutuando (a animação em CSS dura o mesmo). */
export const REACTION_MS = 2600;
const MAX_FLOATING = 24;
/** Uma pessoa não consegue encher a tela: no máximo uma reação a cada tanto tempo (de quem manda e de quem recebe). */
const REACTION_GAP_MS = 300;

/**
 * Mão levantada e reações da chamada, pelo canal de dados do LiveKit (nada passa pelo servidor do app).
 * Fica dentro de <LiveKitRoom>. Quem entra depois recebe o estado da minha mão porque eu a reenvio só para ele.
 */
export default function CallSignals({ children, deafened = false }: { children: ReactNode; deafened?: boolean }) {
  const room = useRoomContext();
  const deafenedRef = useRef(deafened);
  deafenedRef.current = deafened;
  const lastBoard = useRef(0);
  const gate = useRef(createReceiveGate());
  const [hands, setHands] = useState<readonly string[]>([]);
  const [reactions, setReactions] = useState<readonly FloatingReaction[]>([]);
  // O mesmo que `hands`, para decidir (som, reenvio) sem esperar o React redesenhar.
  const handsRef = useRef<readonly string[]>([]);
  const myHand = useRef(false);
  const [myHandShown, setMyHandShown] = useState(false);
  const lastSent = useRef(0);
  const lastFrom = useRef(new Map<string, number>());
  const counter = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const send = useCallback(
    (signal: Signal, to?: string[]) => {
      void room.localParticipant
        .publishData(encodeSignal(signal), { reliable: true, topic: SIGNAL_TOPIC, ...(to ? { destinationIdentities: to } : {}) })
        .catch(() => {
          // Sem conexão agora: o sinal simplesmente não sai.
        });
    },
    [room]
  );

  const changeHand = useCallback((identity: string, on: boolean): boolean => {
    const has = handsRef.current.includes(identity);
    if (on === has) return false;
    handsRef.current = on ? [...handsRef.current, identity] : handsRef.current.filter((id) => id !== identity);
    setHands(handsRef.current);
    return true;
  }, []);

  const addReaction = useCallback((identity: string, emoji: string) => {
    const key = ++counter.current;
    setReactions((list) => [...list.slice(-(MAX_FLOATING - 1)), { key, identity, emoji }]);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setReactions((list) => list.filter((r) => r.key !== key));
    }, REACTION_MS);
    timers.current.add(timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    function onData(payload: Uint8Array, participant?: RemoteParticipant, _kind?: unknown, topic?: string) {
      if (topic !== SIGNAL_TOPIC || !participant) return;
      const signal = decodeSignal(payload);
      if (!signal) return;
      const who = participant.identity;
      if (signal.t === "hand") {
        // Só toca quando alguém acabou de levantar (não quando reenvia para mim ao eu entrar).
        if (changeHand(who, signal.on) && signal.on) playSound("hand");
      } else if (signal.t === "sound") {
        // Soundboard: só toca se eu escolhi ouvir, não estou ensurdecido, não silenciei essa pessoa e ela pode falar na sala.
        if (participant.permissions?.canPublish === false) return;
        const settings = getBoardSettings();
        if (!settings.listen || deafenedRef.current || getVoicePref(accountIdOfIdentity(who)).muted) return;
        if (!gate.current.accept(who, Date.now())) return;
        // Ouvir é livre: toca mesmo um som que eu ainda não abri (se o arquivo ainda não chegou, espera um pouco por ele).
        const sound = boardSound(signal.id);
        if (sound) void playBoardSoundReady(signal.id, settings.volume).then((played) => played && addReaction(who, sound.emoji));
      } else {
        const now = Date.now();
        if (now - (lastFrom.current.get(who) ?? 0) < REACTION_GAP_MS) return;
        lastFrom.current.set(who, now);
        addReaction(who, signal.emoji);
      }
    }
    function onLeft(participant: RemoteParticipant) {
      changeHand(participant.identity, false);
      lastFrom.current.delete(participant.identity);
      gate.current.forget(participant.identity);
    }
    function onJoined(participant: RemoteParticipant) {
      // Quem acabou de entrar não sabe da minha mão: eu conto só para ele.
      if (myHand.current) send({ t: "hand", on: true }, [participant.identity]);
    }
    // Baixa em segundo plano os arquivos dos sons básicos e dos que eu já abri (os dos outros chegam sob demanda, ao tocarem).
    preloadBoardSounds();
    void refreshSoundUnlocks().then(() => preloadBoardSounds(EARNED_IDS.filter((id) => isSoundOpen(id))));
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantDisconnected, onLeft);
    room.on(RoomEvent.ParticipantConnected, onJoined);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantDisconnected, onLeft);
      room.off(RoomEvent.ParticipantConnected, onJoined);
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    };
  }, [room, send, addReaction, changeHand]);

  const toggleHand = useCallback(() => {
    const on = !myHand.current;
    myHand.current = on;
    setMyHandShown(on);
    changeHand(room.localParticipant.identity, on);
    send({ t: "hand", on });
  }, [room, send, changeHand]);

  const react = useCallback(
    (emoji: string) => {
      if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) return;
      const now = Date.now();
      if (now - lastSent.current < REACTION_GAP_MS) return;
      lastSent.current = now;
      send({ t: "react", emoji });
      addReaction(room.localParticipant.identity, emoji);
    },
    [room, send, addReaction]
  );

  const playBoard = useCallback(
    (id: string) => {
      if (!isBoardId(id) || !isSoundOpen(id)) return;
      const now = Date.now();
      if (!canSend(lastBoard.current, now)) return;
      lastBoard.current = now;
      send({ t: "sound", id });
      const sound = boardSound(id);
      // O meu eu ouço sempre (se não estou ensurdecido), mesmo com "ouvir os outros" desligado.
      if (sound && !deafenedRef.current) void playBoardSoundReady(id, getBoardSettings().volume).then((played) => played && addReaction(room.localParticipant.identity, sound.emoji));
    },
    [room, send, addReaction]
  );

  const value = useMemo<CallSignalsValue>(
    () => ({ hands, myHand: myHandShown, toggleHand, react, reactions, playBoard }),
    [hands, myHandShown, toggleHand, react, reactions, playBoard]
  );

  return <CallSignalsContext.Provider value={value}>{children}</CallSignalsContext.Provider>;
}
