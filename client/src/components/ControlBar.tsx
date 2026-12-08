import { useRef, type ReactNode } from "react";
import { useLocalParticipant } from "@livekit/components-react";
import { useScreenShare } from "../hooks/useScreenShare";
import { useSettings } from "../hooks/useSettings";
import { toAudioProcessing } from "../lib/devices/prefs";
import { playSound } from "../lib/sounds/engine";
import { resolvePreset } from "../lib/screenShare/settings";
import {
  GearIcon,
  HeadphonesIcon,
  HeadphonesOffIcon,
  LeaveIcon,
  MicIcon,
  MicOffIcon,
  ScreenShareIcon,
  ScreenShareOffIcon,
  VideoIcon,
  VideoOffIcon,
} from "./icons";
import ScreenShareStatsMenu from "./ScreenShareStatsMenu";
import ScreenSourcePicker from "./ScreenSourcePicker";
import type { SettingsTabId } from "./settings/settingsTabs";

interface ControlBarProps {
  deafened: boolean;
  onDeafenChange: (deafened: boolean) => void;
  onLeave: () => void;
  /** Abre as Configurações, opcionalmente já numa aba específica. */
  onOpenSettings: (tab?: SettingsTabId) => void;
  onError: (message: string | null) => void;
}

type Tone = "normal" | "active" | "danger";

const toneClasses: Record<Tone, string> = {
  normal: "bg-surface-600 text-white hover:bg-surface-700",
  active: "bg-accent text-surface-900 hover:bg-accent-hover",
  danger: "bg-red-600 text-white hover:bg-red-700",
};

function ControlButton(props: {
  label: string;
  tone: Tone;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={props.label}
      title={props.label}
      className={`flex h-11 w-11 items-center justify-center rounded-full transition disabled:cursor-wait disabled:opacity-60 sm:h-12 sm:w-12 ${toneClasses[props.tone]}`}
    >
      {props.children}
    </button>
  );
}

export default function ControlBar({ deafened, onDeafenChange, onLeave, onOpenSettings, onError }: ControlBarProps) {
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
    <footer className="flex flex-wrap items-center justify-center gap-2 bg-surface-800 px-4 py-3 sm:gap-3 md:rounded-2xl md:bg-surface-800/75 md:panel">
      <ControlButton
        label={isMicrophoneEnabled ? "Mutar microfone" : "Desmutar microfone"}
        tone={isMicrophoneEnabled ? "normal" : "danger"}
        onClick={() => void toggleMic()}
      >
        {isMicrophoneEnabled ? <MicIcon /> : <MicOffIcon />}
      </ControlButton>

      <ControlButton
        label={deafened ? "Voltar a ouvir" : "Ensurdecer"}
        tone={deafened ? "danger" : "normal"}
        onClick={() => void toggleDeafen()}
      >
        {deafened ? <HeadphonesOffIcon /> : <HeadphonesIcon />}
      </ControlButton>

      <ControlButton
        label={isCameraEnabled ? "Desligar câmera" : "Ligar câmera"}
        tone={isCameraEnabled ? "active" : "normal"}
        onClick={() => void toggleCamera()}
      >
        {isCameraEnabled ? <VideoIcon /> : <VideoOffIcon />}
      </ControlButton>

      {screen.isSupported && (
        <>
          <ControlButton
            label={screen.isSharing ? "Parar compartilhamento" : "Compartilhar tela"}
            tone={screen.isSharing ? "active" : "normal"}
            onClick={() => void screen.toggle()}
            disabled={screen.isPending}
          >
            {screen.isSharing ? <ScreenShareOffIcon /> : <ScreenShareIcon />}
          </ControlButton>
          {screen.isSharing && <ScreenShareStatsMenu onOpenQualitySettings={() => onOpenSettings("screen")} />}
        </>
      )}

      <ControlButton label="Configurações" tone="normal" onClick={() => onOpenSettings()}>
        <GearIcon />
      </ControlButton>

      {screen.pickerOpen && <ScreenSourcePicker onPick={(s) => void screen.confirmSource(s)} onClose={screen.closePicker} />}

      <ControlButton
        label="Sair da sala"
        tone="danger"
        onClick={() => {
          playSound("selfLeave");
          onLeave();
        }}
      >
        <LeaveIcon />
      </ControlButton>
    </footer>
  );
}
