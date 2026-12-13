import { useContext, useRef, useState } from "react";
import { CallGroupContext } from "../contexts/callGroupContext";
import { can } from "../lib/roles";
import { useLocalParticipant } from "@livekit/components-react";
import { useCallSignals } from "../hooks/useCallSignals";
import { useChat, useTotalUnread } from "../hooks/useChat";
import { useToast } from "../hooks/useToast";
import { useFriends } from "../hooks/useFriends";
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
  HeadphonesOffIcon,
  LeaveIcon,
  MicIcon,
  MicOffIcon,
  ScreenShareIcon,
  ScreenShareOffIcon,
  SearchIcon,
  SmileIcon,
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
  const maySpeak = !callGroup || can(callGroup, "call.speak");
  const mayVideo = !callGroup || can(callGroup, "call.video");
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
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
    if (!maySpeak) {
      onError("Seu cargo não permite usar o microfone neste servidor.");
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
      onError("Seu cargo não permite ligar a câmera neste servidor.");
      return;
    }
    try {
      onError(null);
      await localParticipant.setCameraEnabled(!isCameraEnabled);
    } catch {
      onError("Não foi possível ligar a câmera. Confira se ela está conectada e liberada no navegador.");
    }
  }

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
        label={!maySpeak ? "Microfone (seu cargo não permite falar)" : isMicrophoneEnabled ? "Mutar microfone" : "Desmutar microfone"}
        tone={isMicrophoneEnabled ? "normal" : "danger"}
        dimmed={!maySpeak}
        onClick={() => void toggleMic()}
      >
        {isMicrophoneEnabled ? <MicIcon /> : <MicOffIcon />}
      </DockButton>

      <DockButton
        label={deafened ? "Voltar a ouvir" : "Ensurdecer"}
        tone={deafened ? "danger" : "normal"}
        onClick={() => void toggleDeafen()}
      >
        {deafened ? <HeadphonesOffIcon /> : <HeadphonesIcon />}
      </DockButton>

      <DockButton
        label={!mayVideo ? "Câmera (seu cargo não permite vídeo)" : isCameraEnabled ? "Desligar câmera" : "Ligar câmera"}
        tone={isCameraEnabled ? "active" : "normal"}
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

      {chatChannelId && (
        <DockButton
          label={openChannelId === chatChannelId ? "Fechar o chat" : "Abrir o chat"}
          tone={openChannelId === chatChannelId ? "active" : "normal"}
          badge={openChannelId === chatChannelId ? 0 : unread}
          onClick={() => (openChannelId === chatChannelId ? closeChat() : openChat(chatChannelId))}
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
