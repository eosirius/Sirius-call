import { useRoomContext } from "@livekit/components-react";
import { RoomEvent, type Participant } from "livekit-client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { INACTIVE_STAGE, StageContext, type StageValue } from "../../contexts/stageContext";
import {
  closeStage,
  inviteToStage,
  lowerHand,
  openStage,
  raiseHand,
  removeFromStage,
  type Channel,
  type Group,
  type StageRole,
} from "../../lib/api";

/** O tópico do pacote de dados que o servidor manda à sala quando algo muda no palco (services/livekit.ts, notifyRoom). */
const STAGE_TOPIC = "stage";

interface StageProviderProps {
  /** A constelação do canal em que estou (null em sala rápida ou ligação). */
  group: Group | null;
  /** O canal em que estou (lista do servidor). */
  channel: Channel | null;
  /** Consulta o servidor de novo agora (o palco muda pouco, mas queremos ver na hora). */
  refresh: () => Promise<void>;
  /** Aviso passageiro para a pessoa. */
  onNotice: (message: string, tone: "error" | "info") => void;
  children: ReactNode;
}

function subjectOf(identity: string): string {
  const dot = identity.indexOf(".");
  return dot === -1 ? identity : identity.slice(0, dot);
}

/**
 * O estado do palco para a chamada: quem fala, a fila de "levantar mão" e as ações. Fica dentro do <LiveKitRoom>.
 * Os dados vêm da lista de grupos (que se atualiza a cada poucos segundos); quando algo muda, o servidor avisa a sala por um
 * pacote de dados e o LiveKit avisa a minha permissão de falar, e então consultamos de novo na hora.
 * Fora de um canal de palco não faz nada além de passar o valor "inativo".
 */
export default function StageProvider({ group, channel, refresh, onNotice, children }: StageProviderProps) {
  const room = useRoomContext();
  const stage = channel?.type === "stage" && channel.stage ? channel.stage : null;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const groupId = group?.id ?? null;
  const channelId = channel?.id ?? null;

  // Avisos de mudança, só quando o papel muda depois que já o conhecíamos (não ao entrar).
  const lastRole = useRef<StageRole | null>(null);
  const myRole = stage?.myRole ?? null;
  useEffect(() => {
    if (!myRole) {
      lastRole.current = null;
      return;
    }
    const before = lastRole.current;
    lastRole.current = myRole;
    if (before === null || before === myRole) return;
    if (myRole === "speaker" && before === "audience") onNotice("Você foi chamado para falar no palco. Ligue o microfone quando quiser.", "info");
    else if (myRole === "audience" && before !== "audience") onNotice("Você voltou para a plateia.", "info");
  }, [myRole, onNotice]);

  // O servidor avisa a sala quando o palco muda; o LiveKit avisa quando a MINHA permissão de publicar muda.
  useEffect(() => {
    if (!stage) return;
    const onData = (_payload: Uint8Array, _from?: Participant, _kind?: unknown, topic?: string) => {
      if (topic === STAGE_TOPIC) void refresh();
    };
    const onPermission = (_prev: unknown, who: Participant) => {
      if (who.isLocal) void refresh();
    };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantPermissionsChanged, onPermission);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantPermissionsChanged, onPermission);
    };
  }, [room, stage !== null, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = useCallback(
    async (action: (groupId: string, channelId: string) => Promise<void>) => {
      if (!groupId || !channelId || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        await action(groupId, channelId);
        await refresh();
      } catch (err) {
        onNotice(err instanceof Error ? err.message : "Não foi possível fazer isso no palco.", "error");
        void refresh();
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [groupId, channelId, refresh, onNotice]
  );

  const value = useMemo<StageValue>(() => {
    if (!stage || !group || !channel) return INACTIVE_STAGE;
    const moderators = new Set(stage.moderators);
    const speakers = new Set(stage.speakers);
    const roleOf = (identity: string): StageRole => {
      const id = subjectOf(identity);
      return moderators.has(id) ? "moderator" : speakers.has(id) ? "speaker" : "audience";
    };
    return {
      active: true,
      group,
      channel,
      topic: stage.topic,
      description: stage.description,
      closed: stage.closed,
      autoPromoteMin: stage.autoPromoteMin,
      myRole: stage.myRole,
      isModerator: stage.myRole === "moderator",
      isSpeaker: stage.myRole === "speaker",
      handRaised: stage.myHand,
      canRequest: stage.canRequest,
      queue: stage.queue,
      busy,
      roleOf,
      onStage: (identity) => roleOf(identity) !== "audience",
      raise: () => void run((g, c) => raiseHand(g, c)),
      lower: () => void run((g, c) => lowerHand(g, c)),
      invite: (subjectId) => void run((g, c) => inviteToStage(g, c, subjectId)),
      remove: (subjectId) => void run((g, c) => removeFromStage(g, c, subjectId)),
      // Sair do palco = tirar a mim mesmo (não pede permissão nenhuma).
      leave: () => void run((g, c) => removeFromStage(g, c, subjectOf(room.localParticipant.identity))),
      close: () => void run((g, c) => closeStage(g, c)),
      open: () => void run((g, c) => openStage(g, c)),
      refresh,
    };
  }, [stage, group, channel, busy, run, room, refresh]);

  return <StageContext.Provider value={value}>{children}</StageContext.Provider>;
}
