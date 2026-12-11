import { useChat, useUnread } from "../../hooks/useChat";
import type { AuthUser, Channel, Group } from "../../lib/api";
import Avatar from "../Avatar";
import { ChatIcon, SpeakerIcon } from "../icons";
import { StarMark } from "../Logo";
import { SplashMark } from "../SplashScreen";
import GroupIcon from "../groups/GroupIcon";

interface LobbyHomeProps {
  user: AuthUser;
  /** null enquanto carrega. */
  groups: Group[] | null;
  /** Constelação vista agora. */
  viewed: Group | null;
  /** Uma entrada em sala está em andamento. */
  busy: boolean;
  onJoinChannel: (channel: Channel) => void;
  onAddGroup: () => void;
  onQuickRoom: () => void;
}

const MAX_NAMES = 4;

function ChannelCard({ channel, busy, onJoin }: { channel: Channel; busy: boolean; onJoin: (channel: Channel) => void }) {
  const people = channel.participants;
  const extra = people.length - MAX_NAMES;
  const { openChat } = useChat();
  const unread = useUnread(channel.id);
  return (
    <li className="relative">
      <button
        type="button"
        disabled={busy}
        onClick={() => onJoin(channel)}
        aria-label={`Entrar no canal ${channel.name}`}
        className="flex h-full min-h-[5.5rem] w-full flex-col gap-2.5 rounded-2xl bg-surface-700/70 p-3.5 sm:min-h-[7.5rem] sm:gap-3 sm:p-4 text-left outline-none transition hover:bg-surface-600 focus-visible:ring-2 focus-visible:ring-white disabled:cursor-wait disabled:opacity-60"
      >
        <span className="flex items-center gap-2 pr-10">
          <SpeakerIcon className="h-5 w-5 shrink-0 text-accent-hover" />
          <span className="min-w-0 flex-1 truncate font-semibold">{channel.name}</span>
          {people.length > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-speaking" aria-hidden="true" />}
        </span>

        {people.length === 0 ? (
          <span className="text-sm text-gray-400">Vazio. Seja o primeiro a entrar.</span>
        ) : (
          <span className="space-y-1.5 text-sm text-gray-200">
            {people.slice(0, MAX_NAMES).map((p) => (
              <span key={p.identity} className="flex items-center gap-2">
                <Avatar avatar={p.avatar} name={p.name} className="h-6 w-6 text-[10px]" />
                <span className="truncate">{p.name}</span>
              </span>
            ))}
            {extra > 0 && <span className="block text-xs text-gray-400">e mais {extra}</span>}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => openChat(channel.id)}
        aria-label={unread > 0 ? `Abrir chat de ${channel.name} (${unread} ${unread === 1 ? "nova" : "novas"})` : `Abrir chat de ${channel.name}`}
        title={`Chat de ${channel.name}`}
        className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-surface-800/80 text-gray-300 outline-none transition hover:bg-surface-600 hover:text-white focus-visible:ring-2 focus-visible:ring-white"
      >
        <ChatIcon className="h-4 w-4" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
    </li>
  );
}

/** Área principal fora da chamada: os canais da constelação vista, em cartões, ou as boas-vindas. */
export default function LobbyHome({ user, groups, viewed, busy, onJoinChannel, onAddGroup, onQuickRoom }: LobbyHomeProps) {
  const shell = "min-h-0 flex-1 overflow-y-auto rounded-2xl bg-surface-800/50 p-3 panel sm:p-4 md:p-8";

  if (groups === null) {
    return (
      <main className={`${shell} flex items-center justify-center`}>
        <SplashMark />
      </main>
    );
  }

  if (!viewed) {
    const guest = user.kind === "guest";
    return (
      <main className={`${shell} flex flex-col items-center justify-center gap-3 text-center`}>
        <StarMark className="h-14 w-14 sm:h-16 sm:w-16" />
        <h1 className="text-xl font-semibold">{guest ? `Olá, ${user.displayName}` : `Bem-vindo, ${user.displayName}`}</h1>
        <p className="max-w-sm text-sm text-gray-400">
          {guest
            ? "Como convidado você não cria constelações, mas pode entrar numa com um convite ou conversar numa sala rápida."
            : "Crie sua primeira constelação ou entre na de um amigo com um convite."}
        </p>
        {/* Em tela estreita os botões ficam um sobre o outro, na largura toda (mais fácil de tocar); depois, lado a lado. */}
        <div className="mt-2 flex w-full max-w-xs flex-col gap-2 sm:w-auto sm:max-w-none sm:flex-row sm:flex-wrap sm:justify-center">
          <button
            type="button"
            onClick={onAddGroup}
            className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-surface-900 transition hover:bg-accent-hover"
          >
            Nova constelação ou convite
          </button>
          <button
            type="button"
            onClick={onQuickRoom}
            className="rounded-full bg-surface-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-surface-700"
          >
            Sala rápida
          </button>
        </div>
      </main>
    );
  }

  const online = viewed.channels.reduce((sum, c) => sum + c.participants.length, 0);
  const summary =
    online > 0
      ? `${online} ${online === 1 ? "pessoa" : "pessoas"} em chamada agora. Escolha um canal para entrar.`
      : "Ninguém em chamada agora. Escolha um canal para começar.";

  return (
    <main className={shell}>
      <header className="flex items-center gap-3 sm:gap-4">
        <GroupIcon groupId={viewed.id} icon={viewed.icon} glyphClassName="h-12 w-12 shrink-0 text-accent-hover sm:h-14 sm:w-14" boxClassName="h-14 w-14 sm:h-16 sm:w-16" />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold">{viewed.name}</h1>
          <p className="text-sm text-gray-400">{summary}</p>
        </div>
      </header>

      <ul aria-label="Canais de voz" className="mt-4 grid gap-2.5 sm:mt-6 sm:gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {viewed.channels.map((channel) => (
          <ChannelCard key={channel.id} channel={channel} busy={busy} onJoin={onJoinChannel} />
        ))}
      </ul>

      <p className="mt-8 hidden text-xs text-gray-500 md:block">
        Dica: <kbd className="rounded bg-surface-900 px-1.5 py-0.5 font-sans text-gray-400">Ctrl K</kbd> abre a busca para trocar de canal ou constelação em um instante.
      </p>
    </main>
  );
}
