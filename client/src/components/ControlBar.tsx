import { useRef } from "react";
import { useLocalParticipant } from "@livekit/components-react";
import { useChat, useTotalUnread } from "../hooks/useChat";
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
  HeadphonesOffIcon,
  LeaveIcon,
  MicIcon,
  MicOffIcon,
  ScreenShareIcon,
  ScreenShareOffIcon,
  SearchIcon,
  UserPlusIcon,
  VideoIcon,
  VideoOffIcon,
} from "./icons";
import ParticipantElapsed from "./ParticipantElapsed";
import ScreenShareStatsMenu from "./ScreenShareStatsMenu";
import ScreenSourcePicker from "./ScreenSourcePicker";
import type { SettingsTabId } from "./settings/settingsTabs";
import { DockButton, DockDivider, DockIdentity, DockShell } from "./shell/Dock";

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
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const { screenShare: shareSettings, devices } = useSettings();
  const screen = useScreenShare({ preset: resolvePreset(shareSettings), onError });
  // Ao abrir o microfone, usa os ajustes de ruído, eco e volume das Configurações.
  const micOptions = toAudioProcessing(devices);
  // Lembra se o microfone estava aberto antes de ensurdecer, para restaurar depois
  const micBeforeDeafen = useRef(false);

  async function toggleMic() {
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
        label={isMicrophoneEnabled ? "Mutar microfone" : "Desmutar microfone"}
        tone={isMicrophoneEnabled ? "normal" : "danger"}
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
        label={isCameraEnabled ? "Desligar câmera" : "Ligar câmera"}
        tone={isCameraEnabled ? "active" : "normal"}
        onClick={() => void toggleCamera()}
      >
        {isCameraEnabled ? <VideoIcon /> : <VideoOffIcon />}
      </DockButton>

      {screen.isSupported && (
        <>
          <DockButton
            label={screen.isSharing ? "Parar compartilhamento" : "Compartilhar tela"}
            tone={screen.isSharing ? "active" : "normal"}
            onClick={() => void screen.toggle()}
            disabled={screen.isPending}
          >
            {screen.isSharing ? <ScreenShareOffIcon /> : <ScreenShareIcon />}
          </DockButton>
          {screen.isSharing && <ScreenShareStatsMenu onOpenQualitySettings={() => onOpenSettings("screen")} />}
        </>
      )}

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
        <DockButton label="Amigos" tone="ghost" badge={friends.overview?.attention ?? 0} onClick={onToggleFriends}>
          <UserPlusIcon />
        </DockButton>
      )}

      {/* Só chamada e transmissão (áudio, vídeo, tela). As configurações gerais ficam na engrenagem da barra lateral. */}
      <DockButton label="Configurações da chamada" tone="ghost" onClick={() => onOpenSettings("audio-video")}>
        <GearIcon />
      </DockButton>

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
    </DockShell>
  );
}
