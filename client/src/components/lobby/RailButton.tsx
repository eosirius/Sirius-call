import type { ReactNode } from "react";

interface RailButtonProps {
  /** Texto do balão e da leitura de tela (o botão só tem ícone ou iniciais). */
  label: string;
  /** "group": ícone de um grupo. "action": criar. "muted": atalho secundário. */
  tone?: "group" | "action" | "muted";
  selected?: boolean;
  /** Bolinha verde de "tem gente em chamada". */
  online?: boolean;
  onClick: () => void;
  children: ReactNode;
}

const TONES = {
  group: {
    idle: "bg-surface-700 text-gray-100 hover:bg-star-gradient hover:text-white",
    selected: "bg-star-gradient text-white shadow-[0_0_16px_rgba(56,189,248,0.45)]",
  },
  action: {
    idle: "bg-surface-700 text-speaking hover:bg-speaking hover:text-surface-900",
    selected: "bg-speaking text-surface-900",
  },
  muted: {
    idle: "bg-surface-800 text-gray-400 hover:bg-surface-600 hover:text-white",
    selected: "bg-surface-600 text-white",
  },
} as const;

/** Botão redondo da faixa da esquerda. Selecionado, vira um quadrado arredondado com uma barrinha ao lado. */
export default function RailButton({ label, tone = "group", selected = false, online = false, onClick, children }: RailButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-current={selected ? "true" : undefined}
      className={`relative flex h-12 w-12 shrink-0 items-center justify-center text-sm font-semibold outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-white ${
        selected ? "rounded-2xl" : "rounded-full hover:rounded-2xl"
      } ${selected ? TONES[tone].selected : TONES[tone].idle}`}
    >
      {selected && <span className="absolute -left-3 top-1/2 h-8 w-1 -translate-y-1/2 rounded-r bg-accent-hover" aria-hidden="true" />}
      {children}
      {online && (
        <span
          className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full bg-speaking ring-2 ring-surface-900"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
