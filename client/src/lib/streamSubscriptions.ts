import { RemoteTrackPublication, RoomEvent, Track, type Participant, type RemoteParticipant, type Room } from "livekit-client";
import {
  INITIAL_WATCH_STATE,
  isWatching,
  keepWatchingWhenAskingFromNowOn,
  leaveStream,
  resetForAuto,
  streamEnded,
  watchStream,
  type WatchMode,
  type WatchState,
} from "./streamWatch";

const SCREEN_SOURCES = [Track.Source.ScreenShare, Track.Source.ScreenShareAudio];
/** Voz e câmera: tudo que não é tela. Se a sala foi aberta sem assinatura automática, somos nós que assinamos. */
const MEDIA_SOURCES = [Track.Source.Microphone, Track.Source.Camera];

/** Intervalo da "rede de segurança" que confere se voz e câmera de todo mundo estão assinadas (só se a sala não assina sozinha). */
const REPAIR_INTERVAL_MS = 4000;

export type StreamSound = "streamJoin" | "streamLeave";

export interface StreamSubscriptionsOptions {
  room: Room;
  mode: WatchMode;
  /**
   * A sala foi aberta SEM assinatura automática (modo "exigir clique"). Assim a tela de ninguém é baixada antes do clique,
   * mas passamos a ser responsáveis por assinar a voz e a câmera de todos.
   */
  manualConnect: boolean;
  playSound: (name: StreamSound) => void;
}

function isScreen(source: Track.Source): boolean {
  return SCREEN_SOURCES.includes(source);
}

/**
 * Decide, dentro da sala, quais transmissões de tela eu recebo.
 * Fica em lib/ (sem React) para poder ser testado com uma sala de mentira; `StreamWatchProvider` liga isso à tela.
 *
 * Regras:
 * - Só mexe em tela (vídeo e áudio da tela). Voz e câmera nunca são canceladas.
 * - Exceção de segurança: se a sala foi aberta sem assinatura automática, assina voz e câmera de todos e confere de novo a cada poucos segundos.
 */
export class StreamSubscriptions {
  private readonly room: Room;
  private readonly manualConnect: boolean;
  private readonly playSound: (name: StreamSound) => void;
  private mode: WatchMode;
  private state: WatchState = INITIAL_WATCH_STATE;
  private version = 0;
  private listeners = new Set<() => void>();
  private repairTimer: ReturnType<typeof setInterval> | undefined;

  constructor(options: StreamSubscriptionsOptions) {
    this.room = options.room;
    this.mode = options.mode;
    this.manualConnect = options.manualConnect;
    this.playSound = options.playSound;
  }

  // ---- para a tela (useSyncExternalStore) -------------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  private changed(next: WatchState): void {
    if (next === this.state) return;
    this.state = next;
    this.version += 1;
    this.listeners.forEach((listener) => listener());
  }

  watching(participant: Participant): boolean {
    return participant.isLocal || isWatching(this.state, this.mode, participant.identity);
  }

  // ---- ações da pessoa --------------------------------------------------------------------------------

  watch(participant: Participant): void {
    this.changed(watchStream(this.state, participant.identity));
    this.setScreenSubscribed(participant, true);
    this.playSound("streamJoin");
  }

  leave(participant: Participant): void {
    this.changed(leaveStream(this.state, participant.identity));
    this.setScreenSubscribed(participant, false);
    this.playSound("streamLeave");
  }

  /** A pessoa trocou a opção nas Configurações durante a chamada. */
  setMode(next: WatchMode): void {
    if (next === this.mode) return;
    const previous = this.mode;
    this.mode = next;
    if (previous === "auto" && next === "ask") {
      const sharing: string[] = [];
      for (const participant of this.room.remoteParticipants.values()) {
        if (participant.getTrackPublication(Track.Source.ScreenShare)) sharing.push(participant.identity);
      }
      this.changed(keepWatchingWhenAskingFromNowOn(this.state, sharing));
    } else if (next === "auto") {
      this.changed(resetForAuto(this.state));
    }
    // Mesmo sem mudar a lista, a tela precisa se redesenhar com o modo novo.
    this.version += 1;
    this.listeners.forEach((listener) => listener());
    this.applyScreenSubscriptions();
  }

  // ---- ligação com a sala -----------------------------------------------------------------------------

  start(): () => void {
    const room = this.room;
    const onPublished = (publication: RemoteTrackPublication, participant: RemoteParticipant) => this.handlePublished(publication, participant);
    const onSubscribed = (_track: unknown, publication: RemoteTrackPublication, participant: RemoteParticipant) =>
      this.handleSubscribed(publication, participant);
    const onUnpublished = (publication: RemoteTrackPublication, participant: RemoteParticipant) => {
      // Só o vídeo da tela encerra a transmissão (o áudio da tela some junto).
      if (publication.source === Track.Source.ScreenShare) this.changed(streamEnded(this.state, participant.identity));
    };
    const onParticipantGone = (participant: RemoteParticipant) => this.changed(streamEnded(this.state, participant.identity));
    const onRepairEvent = () => this.repairMedia();

    room.on(RoomEvent.TrackPublished, onPublished);
    room.on(RoomEvent.TrackSubscribed, onSubscribed);
    room.on(RoomEvent.TrackUnpublished, onUnpublished);
    room.on(RoomEvent.ParticipantDisconnected, onParticipantGone);
    room.on(RoomEvent.ParticipantConnected, onRepairEvent);
    room.on(RoomEvent.Connected, onRepairEvent);
    room.on(RoomEvent.Reconnected, onRepairEvent);

    if (this.manualConnect) {
      this.repairMedia();
      this.repairTimer = setInterval(() => this.repairMedia(), REPAIR_INTERVAL_MS);
    }
    this.applyScreenSubscriptions();

    return () => {
      room.off(RoomEvent.TrackPublished, onPublished);
      room.off(RoomEvent.TrackSubscribed, onSubscribed);
      room.off(RoomEvent.TrackUnpublished, onUnpublished);
      room.off(RoomEvent.ParticipantDisconnected, onParticipantGone);
      room.off(RoomEvent.ParticipantConnected, onRepairEvent);
      room.off(RoomEvent.Connected, onRepairEvent);
      room.off(RoomEvent.Reconnected, onRepairEvent);
      if (this.repairTimer !== undefined) clearInterval(this.repairTimer);
      this.repairTimer = undefined;
    };
  }

  // ---- internos ---------------------------------------------------------------------------------------

  private handlePublished(publication: RemoteTrackPublication, participant: RemoteParticipant): void {
    if (isScreen(publication.source)) {
      if (this.watching(participant)) publication.setSubscribed(true);
      // Sala com assinatura automática: o servidor já vai mandar; cancelamos o quanto antes se eu não quero.
      else if (!this.manualConnect) publication.setSubscribed(false);
    } else if (this.manualConnect) {
      publication.setSubscribed(true);
    }
  }

  private handleSubscribed(publication: RemoteTrackPublication, participant: RemoteParticipant): void {
    // Reconexão ou assinatura automática: se a tela chegou e eu não quero, cancela.
    if (isScreen(publication.source) && !this.watching(participant)) publication.setSubscribed(false);
  }

  private setScreenSubscribed(participant: Participant, subscribed: boolean): void {
    for (const source of SCREEN_SOURCES) {
      const publication = participant.getTrackPublication(source);
      if (publication instanceof RemoteTrackPublication) publication.setSubscribed(subscribed);
    }
  }

  /** Põe todas as telas no estado que o modo e as minhas escolhas pedem. */
  private applyScreenSubscriptions(): void {
    for (const participant of this.room.remoteParticipants.values()) {
      const want = this.watching(participant);
      for (const source of SCREEN_SOURCES) {
        const publication = participant.getTrackPublication(source);
        if (!(publication instanceof RemoteTrackPublication)) continue;
        if (want && !publication.isSubscribed) publication.setSubscribed(true);
        else if (!want && (publication.isSubscribed || this.manualConnect === false)) publication.setSubscribed(false);
      }
    }
  }

  /** Só em sala sem assinatura automática: garante voz e câmera de todos. */
  private repairMedia(): void {
    if (!this.manualConnect) return;
    for (const participant of this.room.remoteParticipants.values()) {
      for (const source of MEDIA_SOURCES) {
        const publication = participant.getTrackPublication(source);
        if (publication instanceof RemoteTrackPublication && !publication.isSubscribed) publication.setSubscribed(true);
      }
    }
  }
}
