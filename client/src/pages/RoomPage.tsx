import { useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { DisconnectReason } from "livekit-client";
import CallFrame, { channelIdOfRoom } from "../components/call/CallFrame";
import CallPanelHeader from "../components/call/CallPanelHeader";
import BandwidthSaver from "../components/call/BandwidthSaver";
import CallSignals from "../components/call/CallSignals";
import CallSounds from "../components/CallSounds";
import VoiceMixer from "../components/call/VoiceMixer";
import ControlBar from "../components/ControlBar";
import MicNoiseFilter from "../components/MicNoiseFilter";
import SharePerfMode from "../components/SharePerfMode";
import StreamWatchProvider from "../components/StreamWatchProvider";
import WatchTimeReporter from "../components/WatchTimeReporter";
import DeviceSync from "../components/DeviceSync";
import RoomArea from "../components/call/RoomArea";
import type { ChatSlot } from "../components/shell/AppFrame";
import SettingsDialog from "../components/settings/LazySettingsDialog";
import type { SettingsTabId } from "../components/settings/settingsTabs";
import { useLeaveGuard } from "../hooks/useLeaveGuard";
import { useSettings } from "../hooks/useSettings";
import type { AuthUser, JoinTarget, Session } from "../lib/api";
import { joinMutedSnapshot, opensMicOnJoin } from "../lib/call/joinPrefs";
import { buildRoomOptions } from "../lib/roomOptions";

interface RoomPageProps {
  session: Session;
  user: AuthUser;
  /** O usuário clicou em sair. */
  onLeave: () => void;
  /** A conexão com a sala caiu ou foi encerrada. `removed`: alguém com cargo tirou você da chamada. */
  onDisconnected: (room: string, removed: boolean) => void;
  /** Troca de sala ou de canal sem passar pelo lobby. */
  onSwitch: (target: JoinTarget) => Promise<void>;
}

export default function RoomPage({ session, user, onLeave, onDisconnected, onSwitch }: RoomPageProps) {
  // Fechar ou recarregar a aba no meio da chamada pede confirmação (opção em Configurações → Áudio e vídeo).
  useLeaveGuard();
  const [error, setError] = useState<string | null>(null);
  const [deafened, setDeafened] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>("audio-video");
  const { devices, screenShare } = useSettings();
  // Entrar mudo: lido uma vez por conexão (mudar a opção no meio da chamada não mexe no microfone de quem já está nela).
  const [micOnJoin] = useState(() => opensMicOnJoin(session.stageRole, joinMutedSnapshot()));
  // Calculado uma única vez por conexão: um objeto novo a cada render recriaria a conexão com a sala.
  const [roomOptions] = useState(() => buildRoomOptions(devices));
  // Em "exigir clique", a sala abre sem assinatura automática: a tela de ninguém é baixada antes do clique.
  // (Quem tem "assistir automaticamente" mantém exatamente o comportamento de antes.) Também é fixo por conexão.
  const [connection] = useState(() => {
    const manualConnect = screenShare.watchMode === "ask";
    return { manualConnect, connectOptions: { autoSubscribe: !manualConnect } };
  });

  function openSettings(tab?: SettingsTabId) {
    // Sem aba definida (engrenagem da barra lateral), abre as configurações gerais (Perfil). A chamada pede "audio-video" ou "screen".
    setSettingsTab(tab ?? "profile");
    setSettingsOpen(true);
  }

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
      connectOptions={connection.connectOptions}
      connect
      // Num canal de palco ninguém abre o microfone sozinho: a plateia nem pode, e quem fala liga quando for a hora.
      audio={micOnJoin}
      video={false}
      onDisconnected={(reason) => onDisconnected(session.room, reason === DisconnectReason.PARTICIPANT_REMOVED)}
      onError={(err) => setError(err.message)}
      onMediaDeviceFailure={(_failure, kind) => {
        // O compartilhamento de tela trata os próprios erros (e cancelar a escolha não é erro),
        // então só avisamos aqui quando o problema é de microfone ou câmera.
        if (!kind) return;
        setError("Não foi possível acessar o microfone ou a câmera. Libere a permissão no navegador.");
      }}
      className="h-full"
    >
      {/* Decide quais telas compartilhadas eu recebo (assistir / sair). Fica acima de tudo para continuar ativo
          mesmo quando o chat de outro canal ocupa a tela. */}
      <StreamWatchProvider mode={screenShare.watchMode} manualConnect={connection.manualConnect} deafened={deafened}>
        {/* Toca o áudio dos outros participantes, inclusive o áudio de telas compartilhadas.
            Ensurdecer silencia tudo. */}
        <RoomAudioRenderer muted={deafened} />
        {/* Volume e "mutar para mim" de cada pessoa (escolhas só suas). */}
        <VoiceMixer deafened={deafened} />
        {/* Aplica o microfone, a saída de som e a câmera escolhidos antes. */}
        <DeviceSync />
        {/* Filtro de ruído avançado no microfone. */}
        <MicNoiseFilter />
        {/* Para as animações decorativas enquanto você transmite a tela (sobra GPU para o jogo). */}
        <SharePerfMode />
        {/* Conta o tempo assistindo transmissões para as conquistas (o servidor confere). */}
        <WatchTimeReporter />
        {/* Sons de entrada e saída da chamada. */}
        <CallSounds />
        {/* Economia de dados: a qualidade das câmeras dos outros (escolha de quem assiste). */}
        <BandwidthSaver />

        {/* Mão levantada e reações (pelo canal de dados do LiveKit). */}
        <CallSignals deafened={deafened}>
        {/* O mesmo quadro do lobby (constelações e canais no alto, dock embaixo) em volta da sala. */}
        <CallFrame
          session={session}
          user={user}
          onSwitch={switchTo}
          onOpenSettings={openSettings}
          dock={(actions) => (
            <ControlBar
              user={user}
              deafened={deafened}
              onDeafenChange={setDeafened}
              onLeave={onLeave}
              onOpenSettings={openSettings}
              onOpenPalette={actions.openPalette}
              onToggleFriends={actions.toggleFriends}
              onError={setError}
              chatChannelId={channelIdOfRoom(session.room)}
            />
          )}
        >
          {(chat: ChatSlot) =>
            // Chat de outro canal: ocupa a tela e a chamada segue ativa (o dock continua com microfone e tudo mais).
            chat.panel && chat.layout === "full" ? (
              chat.panel
            ) : (
              <div className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row md:gap-3">
                {/* No celular, com o chat aberto a sala fica oculta (só o texto na tela; a chamada segue ativa, o dock continua). */}
                {/* Sem chat aberto, a sala ocupa o meio. Com o chat do canal aberto, no computador o chat vira o meio
                    e a sala vai para o painel da direita (nome, cronômetro, duas colunas e a lista de participantes). */}
                <div
                  className={`min-h-0 min-w-0 flex-1 flex-col ${
                    chat.panel ? "hidden md:order-2 md:flex md:w-[24rem] md:flex-none md:overflow-hidden md:rounded-2xl md:bg-surface-800 md:panel lg:w-[27rem]" : "flex"
                  }`}
                >
                  {chat.panel && <CallPanelHeader title={session.title.replace(/^#\s*/, "")} className="hidden md:block" />}
                  {error && (
                    <p role="alert" className="mb-2 rounded-xl bg-red-500/10 px-4 py-2 text-sm text-red-400">
                      {error}
                    </p>
                  )}
                  <RoomArea panel={chat.panel !== null} />
                </div>
                {chat.panel}
              </div>
            )
          }
        </CallFrame>
        </CallSignals>
      </StreamWatchProvider>

      <SettingsDialog
        open={settingsOpen}
        tab={settingsTab}
        onTabChange={setSettingsTab}
        onClose={() => setSettingsOpen(false)}
      />
    </LiveKitRoom>
  );
}
