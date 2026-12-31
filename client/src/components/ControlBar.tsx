import { useContext, useEffect, useRef, useState } from "react";
import { callChatChannelId } from "../lib/channels";
import { CallGroupContext } from "../contexts/callGroupContext";
import { can } from "../lib/roles";
import { useLocalParticipant } from "@livekit/components-react";
import { useCallSignals } from "../hooks/useCallSignals";
import { useStage } from "../hooks/useStage";
import { useChat, useTotalUnread } from "../hooks/useChat";
import { useToast } from "../hooks/useToast";
import { useFriends } from "../hooks/useFriends";
import { useCallShortcuts } from "../hooks/useCallShortcuts";
import { usePttSettings, usePushToTalk } from "../hooks/usePushToTalk";
import { keyLabel } from "../lib/voice/ptt";
import { isMacPlatform, shortcutLabel } from "../lib/callShortcuts";
import { useScreenShare } from "../hooks/useScreenShare";
import { useSettings } from "../hooks/useSettings";
import { toAudioProcessing } from "../lib/devices/prefs";
import { playSound } from "../lib/sounds/engine";
import { resolvePreset } from "../lib/screenShare/settings";
import type { AuthUser } from "../lib/api";
import {
  ChatIcon,
  GearIcon,
  HeadphonesIcon,
  HandIcon,
  HandRaiseIcon,
  HeadphonesOffIcon,
  LeaveIcon,
  MicIcon,
  MicOffIcon,
  ScreenShareIcon,
  ScreenShareOffIcon,
  SearchIcon,
  SmileIcon,
  StageIcon,
  UserIcon,
  UserPlusIcon,
  VideoIcon,
  VideoOffIcon,
} from "./icons";
import ParticipantElapsed from "./ParticipantElapsed";
import ReactionTray from "./call/ReactionTray";
import Toast from "./Toast";
import ScreenShareStatsMenu from "./ScreenShareStatsMenu";
import ScreenSourcePicker from "./ScreenSourcePicker";
import type { SettingsTabId } from "./settings/settingsTabs";
import { DockButton, DockDivider, DockIdentity, DockShell } from "./shell/Dock";
import DockMore from "./shell/DockMore";

interface ControlBarProps {
  user: AuthUser;
  deafened: boolean;
  onDeafenChange: (deafened: boolean) => void;
  onLeave: () => void;
  /** Abre as Configurações numa aba específica (a engrenagem da chamada abre "audio-video"). */
  onOpenSettings: (tab?: SettingsTabId) => void;
  /** Abre a busca (Ctrl+K) para trocar de canal sem sair da chamada. */
  onOpenPalette: () => void;
  /** Abre a lista de amigos. */
  onToggleFriends: () => void;
  onError: (message: string | null) => void;
  /** Id do canal da chamada (null numa sala rápida, que não tem chat). */
  chatChannelId: string | null;
}

/** O dock da chamada: a pílula flutuante de baixo com microfone, fones, câmera, tela, busca, Configurações da chamada e sair. */
export default function ControlBar({ user, deafened, onDeafenChange, onLeave, onOpenSettings, onOpenPalette, onToggleFriends, onError, chatChannelId }: ControlBarProps) {
  const { openChannelId, openChat, closeChat } = useChat();
  const unread = useTotalUnread();
  const friends = useFriends();
  // O cargo pode limitar a chamada (microfone, câmera e tela). O servidor também barra no LiveKit; aqui só se explica e se apaga o botão.
  const callGroup = useContext(CallGroupContext);
  // O chat do botão: o texto vinculado ao canal de voz, se houver; senão o chat embutido da voz.
  const chatTargetId = chatChannelId ? callChatChannelId(callGroup, chatChannelId) : null;
  // Num canal de palco, quem fala é o papel no palco: a plateia só ouve (e levanta a mão para pedir a palavra).
  const stage = useStage();
  const maySpeak = stage.active ? stage.myRole !== "audience" : !callGroup || can(callGroup, "call.speak");
  const mayVideo = stage.active ? stage.myRole !== "audience" && can(callGroup, "call.video") : !callGroup || can(callGroup, "call.video");
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const ptt = usePttSettings();
  const { screenShare: shareSettings, devices } = useSettings();
  // Aviso neutro (não é erro): explica, por exemplo, que o celular não consegue compartilhar a tela. Dura um pouco mais, é texto longo.
  const { toast, show: showNotice } = useToast(8000);
  const screen = useScreenShare({ preset: resolvePreset(shareSettings), onError, onNotice: (message) => showNotice(message, "info") });
  // Ao abrir o microfone, usa os ajustes de ruído, eco e volume das Configurações.
  const micOptions = toAudioProcessing(devices);
  // Lembra se o microfone estava aberto antes de ensurdecer, para restaurar depois
  const micBeforeDeafen = useRef(false);
  // A bandeja de reações e mão levantada.
  const [trayOpen, setTrayOpen] = useState(false);
  const { myHand } = useCallSignals();

  async function toggleMic() {
    if (ptt.enabled && maySpeak) {
      // No modo "apertar para falar" o microfone é da tecla: o botão só explica.
      showNotice(`Modo apertar para falar: segure ${keyLabel(ptt.code)} para falar. Dá para mudar em Configurações da chamada → Áudio e vídeo.`, "info");
      return;
    }
    if (!maySpeak) {
      onError(stage.active ? "Você está na plateia. Levante a mão para pedir a palavra e um moderador chama você." : "Seu cargo não permite usar o microfone neste servidor.");
      return;
    }
    try {
      onError(null);
      if (deafened) {
        // Como no Discord: ligar o microfone enquanto ensurdecido também desfaz o ensurdecer
        playSound("micUnmute");
        onDeafenChange(false);
        await localParticipant.setMicrophoneEnabled(true, micOptions);
        return;
      }
      playSound(isMicrophoneEnabled ? "micMute" : "micUnmute");
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled, micOptions);
    } catch {
      onError("Não foi possível usar o microfone. Confira a permissão no navegador.");
    }
  }

  async function toggleDeafen() {
    try {
      onError(null);
      playSound(deafened ? "undeafen" : "deafen");
      if (!deafened) {
        micBeforeDeafen.current = isMicrophoneEnabled;
        onDeafenChange(true);
        await localParticipant.setMicrophoneEnabled(false);
      } else {
        onDeafenChange(false);
        if (micBeforeDeafen.current) {
          await localParticipant.setMicrophoneEnabled(true, micOptions);
        }
      }
    } catch {
      onError("Não foi possível alterar o áudio. Confira a permissão do microfone no navegador.");
    }
  }

  async function toggleCamera() {
    if (!mayVideo) {
      onError(stage.active && stage.myRole === "audience" ? "Você está na plateia: só quem está no palco liga a câmera." : "Seu cargo não permite ligar a câmera neste servidor.");
      return;
    }
    try {
      onError(null);
      await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch {
      onError("Não foi possível ligar a câmera. Confira se ela está conectada e liberada no navegador.");
    }
  }

  // Apertar para falar: o microfone abre só enquanto a tecla está apertada (cargo, palco e ensurdecer continuam mandando).
  const pttHeld = usePushToTalk(
    ptt,
    () => maySpeak && !deafened,
    async (open) => {
      try {
        await localParticipant.setMicrophoneEnabled(open, micOptions);
      } catch {
        onError("Não foi possível usar o microfone. Confira a permissão no navegador.");
      }
    }
  );
  // Ao ligar o modo (ou entrar na chamada com ele ligado) o microfone começa fechado, e fecha de novo se algo o abrir sem a tecla.
  useEffect(() => {
    if (ptt.enabled && isMicrophoneEnabled && !pttHeld.isHeld()) void localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
  }, [ptt.enabled, isMicrophoneEnabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // Atalhos de teclado (Ctrl/Cmd+Shift+M, D, V): fazem o mesmo que os botões do dock, inclusive as mesmas regras de cargo.
  useCallShortcuts({ mic: () => void toggleMic(), deafen: () => void toggleDeafen(), camera: () => void toggleCamera() });
  const mac = isMacPlatform();

  return (
    <DockShell label="Controles da chamada">
      <DockIdentity
        hideOnPhone
        user={user}
        onClick={() => onOpenSettings("profile")}
        subtitle={
          <>
            Na call <ParticipantElapsed participant={localParticipant} />
          </>
        }
      />
      <DockDivider />

      <DockButton
        label={
          !maySpeak
            ? stage.active
              ? "Microfone (você está na plateia)"
              : "Microfone (seu cargo não permite falar)"
            : ptt.enabled
              ? `Apertar para falar (segure ${keyLabel(ptt.code)})`
              : isMicrophoneEnabled
                ? "Mutar microfone"
                : "Desmutar microfone"
        }
        tone={isMicrophoneEnabled ? "normal" : "danger"}
        shortcut={ptt.enabled ? keyLabel(ptt.code) : shortcutLabel("mic", mac)}
        dimmed={!maySpeak}
        onClick={() => void toggleMic()}
      >
        {isMicrophoneEnabled ? <MicIcon /> : <MicOffIcon />}
      </DockButton>

      <DockButton
        label={deafened ? "Voltar a ouvir" : "Ensurdecer"}
        tone={deafened ? "danger" : "normal"}
        shortcut={shortcutLabel("deafen", mac)}
        onClick={() => void toggleDeafen()}
      >
        {deafened ? <HeadphonesOffIcon /> : <HeadphonesIcon />}
      </DockButton>

      <DockButton
        label={!mayVideo ? "Câmera (seu cargo não permite vídeo)" : isCameraEnabled ? "Desligar câmera" : "Ligar câmera"}
        tone={isCameraEnabled ? "active" : "normal"}
        shortcut={shortcutLabel("camera", mac)}
        dimmed={!mayVideo}
        onClick={() => void toggleCamera()}
      >
        {isCameraEnabled ? <VideoIcon /> : <VideoOffIcon />}
      </DockButton>

      {/* O botão sempre existe. Onde o aparelho não consegue capturar a tela (celulares, em geral), ele fica apagado e o toque explica o motivo. */}
      <DockButton
        label={
          screen.isSharing
            ? "Parar compartilhamento"
            : !mayVideo
              ? "Compartilhar tela (seu cargo não permite)"
              : screen.isSupported
              ? "Compartilhar tela"
              : "Compartilhar tela (não disponível neste aparelho)"
        }
        tone={screen.isSharing ? "active" : "normal"}
        dimmed={(!screen.isSupported || !mayVideo) && !screen.isSharing}
        onClick={() => {
          if (!mayVideo && !screen.isSharing) {
            onError("Seu cargo não permite compartilhar a tela neste servidor.");
            return;
          }
          void screen.toggle();
        }}
        disabled={screen.isPending}
      >
        {screen.isSharing ? <ScreenShareOffIcon /> : <ScreenShareIcon />}
      </DockButton>
      {/* O painel "Ao vivo" é para quem ajusta a transmissão no computador: no celular o dock não tem lugar para ele. */}
      {screen.isSharing && (
        <span className="hidden sm:contents">
          <ScreenShareStatsMenu onOpenQualitySettings={() => onOpenSettings("screen")} />
        </span>
      )}

      {/* Palco: a plateia levanta e baixa a mão, o speaker sai do palco e o moderador chama o primeiro da fila. */}
      {stage.active && !stage.isModerator && !stage.isSpeaker && (stage.canRequest || stage.handRaised) && (
        <DockButton label={stage.handRaised ? "Baixar mão" : "Levantar mão"} tone={stage.handRaised ? "active" : "normal"} disabled={stage.busy} onClick={stage.handRaised ? stage.lower : stage.raise}>
          <HandRaiseIcon />
        </DockButton>
      )}
      {stage.active && stage.isSpeaker && (
        <DockButton label="Sair do palco" disabled={stage.busy} onClick={stage.leave}>
          <StageIcon />
        </DockButton>
      )}
      {stage.active && stage.isModerator && (
        <DockButton
          label={stage.queue.length > 0 ? `Convidar ${stage.queue[0].name} para falar (${stage.queue.length} na fila)` : "Convidar para falar (ninguém na fila)"}
          tone={stage.queue.length > 0 ? "active" : "normal"}
          dimmed={stage.queue.length === 0 || stage.closed}
          disabled={stage.busy}
          onClick={() => {
            if (stage.closed) onError("O palco está fechado. Reabra para chamar alguém.");
            else if (stage.queue.length > 0) stage.invite(stage.queue[0].id);
          }}
        >
          <HandRaiseIcon />
        </DockButton>
      )}

      {/* Reações e mão levantada (no celular, o mesmo botão mora no menu "Mais"). */}
      <DockButton
        label={myHand ? "Reações (sua mão está levantada)" : "Reações e mão levantada"}
        tone={trayOpen || myHand ? "active" : "normal"}
        hideOnPhone
        onClick={() => setTrayOpen((open) => !open)}
      >
        {myHand ? <HandIcon /> : <SmileIcon />}
      </DockButton>
      {trayOpen && <ReactionTray onClose={() => setTrayOpen(false)} />}

      {chatTargetId && (
        <DockButton
          label={openChannelId === chatTargetId ? "Fechar o chat" : "Abrir o chat"}
          tone={openChannelId === chatTargetId ? "active" : "normal"}
          badge={openChannelId === chatTargetId ? 0 : unread}
          onClick={() => (openChannelId === chatTargetId ? closeChat() : openChat(chatTargetId))}
        >
          <ChatIcon />
        </DockButton>
      )}

      <DockDivider />

      <DockButton label="Buscar e comandos" shortcut="Ctrl K" tone="ghost" hideOnPhone onClick={onOpenPalette}>
        <SearchIcon />
      </DockButton>

      {friends.enabled && (
        <DockButton label="Amigos" tone="ghost" hideOnPhone badge={friends.overview?.attention ?? 0} onClick={onToggleFriends}>
          <UserPlusIcon />
        </DockButton>
      )}

      {/* Só chamada e transmissão (áudio, vídeo, tela). As configurações gerais ficam na engrenagem da barra lateral. */}
      <DockButton label="Configurações da chamada" tone="ghost" hideOnPhone onClick={() => onOpenSettings("audio-video")}>
        <GearIcon />
      </DockButton>

      {/* No celular, o que não cabe na linha do dock mora aqui. */}
      <DockMore
        items={[
          { label: myHand ? "Reações (mão levantada)" : "Reações e mão levantada", icon: myHand ? <HandIcon /> : <SmileIcon />, onClick: () => setTrayOpen(true) },
          ...(friends.enabled
            ? [{ label: "Amigos", icon: <UserPlusIcon />, badge: friends.overview?.attention ?? 0, onClick: onToggleFriends }]
            : []),
          { label: "Configurações da chamada", icon: <GearIcon />, onClick: () => onOpenSettings("audio-video") },
          { label: "Meu perfil", icon: <UserIcon />, onClick: () => onOpenSettings("profile") },
        ]}
      />

      {screen.pickerOpen && <ScreenSourcePicker onPick={(s) => void screen.confirmSource(s)} onClose={screen.closePicker} />}

      <DockButton
        label="Sair da sala"
        tone="danger"
        onClick={() => {
          playSound("selfLeave");
          onLeave();
        }}
      >
        <LeaveIcon />
      </DockButton>
      <Toast toast={toast} />
    </DockShell>
  );
}
