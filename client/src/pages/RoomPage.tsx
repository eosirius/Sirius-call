import { useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import CallNav from "../components/call/CallNav";
import CallSounds from "../components/CallSounds";
import ControlBar from "../components/ControlBar";
import MicNoiseFilter from "../components/MicNoiseFilter";
import DeviceSync from "../components/DeviceSync";
import { MenuIcon } from "../components/icons";
import RoomLayout from "../components/RoomLayout";
import SettingsDialog from "../components/settings/SettingsDialog";
import type { SettingsTabId } from "../components/settings/settingsTabs";
import { useSettings } from "../hooks/useSettings";
import type { AuthUser, JoinTarget, Session } from "../lib/api";
import { buildRoomOptions } from "../lib/roomOptions";

interface RoomPageProps {
  session: Session;
  user: AuthUser;
  /** O usuário clicou em sair. */
  onLeave: () => void;
  /** A conexão com a sala caiu ou foi encerrada. */
  onDisconnected: (room: string) => void;
  /** Troca de sala ou de canal sem passar pelo lobby. */
  onSwitch: (target: JoinTarget) => Promise<void>;
}

export default function RoomPage({ session, user, onLeave, onDisconnected, onSwitch }: RoomPageProps) {
  const [error, setError] = useState<string | null>(null);
  const [deafened, setDeafened] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("audio-video");
  const { devices } = useSettings();
  // Calculado uma única vez por conexão: um objeto novo a cada render recriaria a conexão com a sala.
  const [roomOptions] = useState(() => buildRoomOptions(devices));

  async function switchTo(target: JoinTarget) {
    try {
      setError(null);
      await onSwitch(target);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível trocar de sala.");
    }
  }

  return (
    <LiveKitRoom
      token={session.token}
      serverUrl={session.url}
      options={roomOptions}
      connect
      audio
      video={false}
      onDisconnected={() => onDisconnected(session.room)}
      onError={(err) => setError(err.message)}
      onMediaDeviceFailure={(_failure, kind) => {
        // O compartilhamento de tela trata os próprios erros (e cancelar a escolha não é erro),
        // então só avisamos aqui quando o problema é de microfone ou câmera.
        if (!kind) return;
        setError("Não foi possível acessar o microfone ou a câmera. Libere a permissão no navegador.");
      }}
      className="flex h-full overflow-hidden md:gap-2 md:p-2"
    >
      {/* Toca o áudio dos outros participantes, inclusive o áudio de telas compartilhadas.
          Ensurdecer silencia tudo. */}
      <RoomAudioRenderer muted={deafened} />
      {/* Aplica o microfone, a saída de som e a câmera escolhidos antes. */}
      <DeviceSync />
      {/* Filtro de ruído avançado no microfone. */}
      <MicNoiseFilter />
      {/* Sons de entrada e saída da chamada. */}
      <CallSounds />

      {/* A mesma faixa de grupos e barra de canais do lobby. */}
      <CallNav
        session={session}
        user={user}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSwitch={switchTo}
        onOpenSettings={(tab) => {
          // Sem aba definida (engrenagem), abre em Áudio e vídeo; o rodapé pede a aba Perfil.
          setSettingsTab(tab ?? "audio-video");
          setSettingsOpen(true);
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col md:gap-2">
        <header className="flex items-center gap-3 bg-surface-800 px-4 py-3 md:rounded-2xl md:bg-surface-800/75 md:panel">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir grupos e canais"
            className="rounded p-1 text-gray-300 hover:text-white md:hidden"
          >
            <MenuIcon />
          </button>
          <h1 className="truncate font-semibold">{session.title}</h1>
          {session.subtitle && <span className="truncate text-sm text-gray-400">{session.subtitle}</span>}
        </header>

        {error && (
          <p role="alert" className="bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <RoomLayout />
        <ControlBar
          deafened={deafened}
          onDeafenChange={setDeafened}
          onLeave={onLeave}
          onOpenSettings={(tab) => {
            if (tab) setSettingsTab(tab);
            setSettingsOpen(true);
          }}
          onError={setError}
        />
      </div>

      <SettingsDialog
        open={settingsOpen}
        tab={settingsTab}
        onTabChange={setSettingsTab}
        onClose={() => setSettingsOpen(false)}
      />
    </LiveKitRoom>
  );
}
