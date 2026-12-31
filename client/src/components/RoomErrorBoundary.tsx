import { Component, type ErrorInfo, type ReactNode } from "react";
import { clearLeaving } from "../lib/motion/ui";

interface Props {
  /** Volta ao lobby (derruba a chamada). */
  onExit: () => void;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Rede de segurança da sala: se algo na tela da chamada falhar ao desenhar, o React desmonta o app inteiro e a janela
 * fica preta para sempre. Aqui a pessoa vê um aviso e um botão para voltar ao lobby.
 */
export default class RoomErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    clearLeaving();
    console.error("Falha ao desenhar a sala", error.message, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex h-full items-center justify-center p-4">
        <div role="alert" className="max-w-sm rounded-2xl bg-surface-800 p-6 text-center panel">
          <p className="text-lg font-semibold text-ink">Algo deu errado na chamada</p>
          <p className="mt-2 text-sm text-gray-300">A tela da sala não conseguiu abrir. Volte ao lobby e entre de novo.</p>
          <button
            type="button"
            onClick={this.props.onExit}
            className="mt-4 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-surface-900 outline-none hover:bg-accent-hover focus-visible:ring-2 focus-visible:ring-ink"
          >
            Voltar ao lobby
          </button>
        </div>
      </main>
    );
  }
}
