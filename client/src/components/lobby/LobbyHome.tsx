import type { AuthUser, Group } from "../../lib/api";
import { StarMark } from "../Logo";

interface LobbyHomeProps {
  user: AuthUser;
  /** null enquanto carrega. */
  groups: Group[] | null;
  selected: Group | null;
  onOpenQuickRoom: () => void;
}

/** Área principal quando não estou em chamada: limpa, só orienta o próximo passo. */
export default function LobbyHome({ user, groups, selected, onOpenQuickRoom }: LobbyHomeProps) {
  let title = "";
  let text = "";

  if (groups === null) {
    title = "Carregando...";
  } else if (selected) {
    const online = selected.channels.reduce((sum, c) => sum + c.participants.length, 0);
    title = "Escolha um canal de voz";
    text =
      online > 0
        ? `Há ${online} ${online === 1 ? "pessoa" : "pessoas"} em chamada em ${selected.name}. Clique em um canal ao lado para entrar.`
        : `Clique em um canal de ${selected.name}, na barra ao lado, para começar uma chamada.`;
  } else if (user.kind === "guest") {
    title = `Olá, ${user.displayName}`;
    text = "Como convidado você não cria grupos, mas pode entrar em um com um convite (botão + à esquerda) ou conversar em uma sala rápida.";
  } else {
    title = `Bem-vindo, ${user.displayName}`;
    text = "Crie seu primeiro grupo ou entre no de um amigo com o botão + na faixa à esquerda.";
  }

  return (
    <main className="hidden flex-1 flex-col items-center justify-center gap-3 bg-surface-800/50 p-6 text-center md:flex md:rounded-2xl md:panel">
      <StarMark className="h-16 w-16" />
      <h1 className="text-xl font-semibold">{title}</h1>
      {text && <p className="max-w-sm text-sm text-gray-400">{text}</p>}
      <button
        type="button"
        onClick={onOpenQuickRoom}
        className="mt-4 text-xs text-gray-400 underline-offset-2 transition hover:text-white hover:underline"
      >
        Entrar numa sala rápida
      </button>
    </main>
  );
}
