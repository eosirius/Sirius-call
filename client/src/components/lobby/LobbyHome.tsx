import type { AuthUser, Group } from "../../lib/api";
import { StarMark } from "../Logo";
import { SplashMark } from "../SplashScreen";

interface LobbyHomeProps {
  user: AuthUser;
  /** null enquanto carrega. */
  groups: Group[] | null;
  /** Constelação vista agora. */
  viewed: Group | null;
  onAddGroup: () => void;
  onQuickRoom: () => void;
}

/** Área principal fora da chamada quando não há chat para mostrar: as boas-vindas (sem constelação) ou o carregamento. Com uma constelação vista, quem ocupa a área é o chat de texto (ver `JoinPage`). */
export default function LobbyHome({ user, groups, viewed, onAddGroup, onQuickRoom }: LobbyHomeProps) {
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

  // Constelação sem canais (não deveria acontecer): só o nome e a dica.
  return (
    <main className={`${shell} flex flex-col items-center justify-center gap-2 text-center`}>
      <h1 className="text-xl font-semibold">{viewed.name}</h1>
      <p className="text-sm text-gray-400">Esta constelação ainda não tem canais.</p>
    </main>
  );
}
