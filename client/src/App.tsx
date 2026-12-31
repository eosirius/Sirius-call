import { fadeOutApp, markRoomSwitch } from "./lib/motion/ui";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "./hooks/useAuth";
import { useSettings } from "./hooks/useSettings";
import { fetchToken, type AuthUser, type JoinTarget, type Session } from "./lib/api";
import DirectCallProvider from "./components/DirectCallProvider";
import { useDirectCall } from "./hooks/useDirectCall";
import ChatProvider from "./components/ChatProvider";
import FriendsProvider from "./components/FriendsProvider";
import FirstRunProvider from "./components/onboarding/FirstRunProvider";
import AchievementProvider from "./components/achievements/AchievementProvider";
import { useChat } from "./hooks/useChat";
import { useTitleBadge } from "./hooks/useTitleBadge";
import { callSummaryText } from "./lib/call/summary";
import AuthPage from "./pages/AuthPage";
import JoinPage from "./pages/JoinPage";
import ThemeChoicePage from "./pages/ThemeChoicePage";
import DesktopIntegration from "./components/DesktopIntegration";
import AutoAway from "./components/status/AutoAway";
import BirthdayGreeting from "./components/BirthdayGreeting";
import WhatsNewController from "./components/WhatsNewController";
import NewVersionNotice from "./components/NewVersionNotice";
import RoomErrorBoundary from "./components/RoomErrorBoundary";
import SplashScreen from "./components/SplashScreen";

// A chamada (LiveKit, grade de vídeo, filtro de ruído) é a parte mais pesada do app. Só baixa depois do login.
const loadRoomPage = () => import("./pages/RoomPage");
const RoomPage = lazy(loadRoomPage);

function Message({ children }: { children: ReactNode }) {
  return <main className="flex min-h-full items-center justify-center p-4 text-center text-gray-300">{children}</main>;
}

/** Porteiro do app: escolha do tema (primeira vez), carregando, tela de entrada ou o app em si, conforme o login. */
export default function App() {
  const { state, retry } = useAuth();
  const { themeChosen } = useSettings();

  // A primeira tela de todas: escolher o tema (uma vez só), antes do login.
  if (!themeChosen) return <ThemeChoicePage />;

  switch (state.status) {
    case "loading":
      return <SplashScreen />;
    case "unreachable":
      return (
        <Message>
          <div className="space-y-3">
            <p>{state.message}</p>
            <button
              type="button"
              onClick={retry}
              className="rounded bg-accent px-4 py-2 font-semibold text-surface-900 transition hover:bg-accent-hover"
            >
              Tentar de novo
            </button>
          </div>
        </Message>
      );
    case "anonymous":
      return <AuthPage />;
    case "authenticated":
      return (
        <ChatProvider user={state.user}>
          <FriendsProvider user={state.user}>
            <AchievementProvider user={state.user}>
              <FirstRunProvider user={state.user}>
                <SignedInApp user={state.user} />
              </FirstRunProvider>
            </AchievementProvider>
          </FriendsProvider>
        </ChatProvider>
      );
  }
}

/** O app para quem já está logado. Ao sair da conta ele é desmontado, então a sala atual é descartada junto. */
function SignedInApp({ user }: { user: AuthUser }) {
  const [session, setSession] = useState<Session | null>(null);
  // Aviso para o lobby (ex.: alguém tirou você da chamada); some depois de mostrado.
  const [notice, setNotice] = useState<string | null>(null);
  // Aviso neutro depois de uma chamada ("Você ficou 12 min na chamada."), no tom de informação.
  const [summary, setSummary] = useState<string | null>(null);

  return (
    <DirectCallProvider
      user={user}
      room={session?.room ?? null}
      onJoin={setSession}
      onEndedInRoom={(room, message) => {
        setSession((current) => (current && current.room === room ? null : current));
        setNotice(message);
      }}
      onNotice={setNotice}
    >
      <SignedInShell user={user} session={session} setSession={setSession} notice={notice} setNotice={setNotice} summary={summary} setSummary={setSummary} />
    </DirectCallProvider>
  );
}

interface ShellProps {
  user: AuthUser;
  session: Session | null;
  setSession: (next: Session | null | ((current: Session | null) => Session | null)) => void;
  notice: string | null;
  setNotice: (message: string | null) => void;
  summary: string | null;
  setSummary: (message: string | null) => void;
}

const isCallRoom = (room: string) => room.startsWith("dc:");

/** Lobby ou sala, conforme haja sessão. */
function SignedInShell({ user, session, setSession, notice, setNotice, summary, setSummary }: ShellProps) {
  const { openChannelId, closeChat } = useChat();
  const { call, hangup } = useDirectCall();
  useTitleBadge(session !== null);

  // Quanto tempo durou a chamada: marca a hora da entrada e, ao voltar ao lobby, avisa (sem sobrepor o aviso de "removido").
  const startedAt = useRef<number | null>(null);
  const wasInCall = useRef(false);
  const noticeNow = useRef(notice);
  noticeNow.current = notice;
  useEffect(() => {
    const inCall = session !== null;
    if (inCall && !wasInCall.current) startedAt.current = Date.now();
    if (!inCall && wasInCall.current) {
      const text = startedAt.current === null ? null : callSummaryText(Date.now() - startedAt.current);
      startedAt.current = null;
      if (text && !noticeNow.current) setSummary(text);
    }
    wasInCall.current = inCall;
  }, [session, setSummary]);

  // Numa sala de ligação direta, a ligação acabar (desliguei pelo aviso "Cancelar", o servidor encerrou) leva de volta ao lobby.
  const inCallRoom = session !== null && isCallRoom(session.room);
  useEffect(() => {
    if (inCallRoom && call === null) setSession(null);
  }, [inCallRoom, call, setSession]);

  // Com o app já na tela, baixa o código da chamada nos tempos ociosos: entrar numa sala fica instantâneo.
  useEffect(() => {
    const idle = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const handle = idle ? idle(() => void loadRoomPage()) : window.setTimeout(() => void loadRoomPage(), 2000);
    return () => {
      if (!idle) window.clearTimeout(handle);
    };
  }, []);

  // Entrou numa chamada: o chat aberto só continua se for o do próprio canal (aí aparece ao lado da sala).
  const room = session?.room ?? null;
  useEffect(() => {
    if (room && openChannelId && room !== `ch:${openChannelId}`) closeChat();
    // Só reage à troca de sala, não ao abrir um chat de outro canal durante a chamada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room]);

  // Troca de sala ou canal: pede um token novo para o destino (o nome continua o da sessão).
  const handleSwitch = useCallback(
    async (target: JoinTarget) => {
      if (!session) return;
      const next = await fetchToken(target);
      // O servidor limpa o nome da sala (ex.: "Geral" vira "geral"). Se for a mesma, não há o que trocar.
      if (next.room === session.room) return;
      // Saiu da ligação direta para outra sala: a ligação acaba.
      if (isCallRoom(session.room)) void hangup();
      // A tela nova entra direto (sem o fade que começa invisível) e nenhum esmaecimento antigo fica para trás.
      markRoomSwitch();
      setSession(next);
    },
    [session, hangup, setSession]
  );

  // Só volta para o lobby se a sala que caiu ainda é a sala atual.
  // Ao trocar de sala, a antiga desconecta depois que a nova já virou a atual.
  const handleDisconnected = useCallback((room: string, removed: boolean) => {
    if (removed) setNotice("Você foi removido da chamada por alguém da tripulação.");
    setSession((current) => (current && current.room === room ? null : current));
  }, [setNotice, setSession]);

  // Sair da chamada: o app esmaece e o lobby entra com fade.
  async function leaveRoom() {
    const wasCall = session !== null && isCallRoom(session.room);
    await fadeOutApp(160);
    if (wasCall) void hangup();
    setSession(null);
  }

  // Links `sirius-call://`, status e avisos do app Tauri. Fica fora do if abaixo para não reiniciar ao entrar numa sala.
  const joinFromDesktop = async (target: JoinTarget) => {
    if (session) await handleSwitch(target);
    else setSession(await fetchToken(target));
  };
  const desktop = (
    <>
      <DesktopIntegration onJoin={joinFromDesktop} />
      <AutoAway inCall={session !== null} />
      <BirthdayGreeting name={user.displayName} isAccount={user.kind === "user"} />
      <WhatsNewController userId={user.id} inCall={session !== null} />
      <NewVersionNotice />
    </>
  );

  if (!session) {
    return (
      <>
        <JoinPage user={user} onJoin={setSession} notice={notice} onNoticeShown={() => setNotice(null)} info={summary} onInfoShown={() => setSummary(null)} />
        {desktop}
      </>
    );
  }

  return (
    <>
      <RoomErrorBoundary key={session.room} onExit={() => void leaveRoom()}>
      <Suspense fallback={<SplashScreen label="Entrando na chamada..." />}>
        <RoomPage
          // Muda a "key" ao trocar de sala, o que recria a conexão do zero com o token novo.
          key={session.room}
          session={session}
          user={user}
          onLeave={() => void leaveRoom()}
          onDisconnected={handleDisconnected}
          onSwitch={handleSwitch}
        />
      </Suspense>
      </RoomErrorBoundary>
      {desktop}
    </>
  );
}
