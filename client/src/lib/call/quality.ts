// Qualidade da conexão de cada pessoa na chamada (o LiveKit mede e avisa). Sem importar o LiveKit: o valor é o texto do
// enum dele ("excellent" | "good" | "poor" | "lost" | "unknown"), assim este arquivo cabe no carregamento inicial.

export interface QualityView {
  /** Barras acesas de 3 (0 = sem conexão). */
  bars: 0 | 1 | 2 | 3;
  /** Texto para leitor de tela e dica. */
  label: string;
  /** Classe de cor (do tema, nunca hex). */
  tone: string;
  /** Só chama atenção quando está ruim; boa ou ótima aparece só ao passar o mouse. */
  alert: boolean;
}

const VIEWS: Record<string, QualityView> = {
  excellent: { bars: 3, label: "Conexão excelente", tone: "text-speaking", alert: false },
  good: { bars: 2, label: "Conexão boa", tone: "text-gray-300", alert: false },
  poor: { bars: 1, label: "Conexão fraca", tone: "text-amber-400", alert: true },
  lost: { bars: 0, label: "Conexão perdida", tone: "text-red-400", alert: true },
};

/** Como mostrar a qualidade; null quando ainda não se sabe (ou o valor é estranho): nada aparece. */
export function qualityView(quality: unknown): QualityView | null {
  return typeof quality === "string" && Object.prototype.hasOwnProperty.call(VIEWS, quality) ? VIEWS[quality] : null;
}
